"""Abruf der Quellen ohne Schlüssel: OpenLigaDB (Bundesliga), ESPN (Live-Daten), RSS (News, YouTube)."""

from __future__ import annotations

import asyncio
from datetime import date
from typing import Any
from urllib.parse import urlparse

import aiohttp
from homeassistant.core import HomeAssistant
from homeassistant.helpers.aiohttp_client import async_get_clientsession

from .const import ESPN_URL, OPENLIGA_URL, VERSION, YOUTUBE_OEMBED, YOUTUBE_RSS

KOPF = {
    "User-Agent": f"Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36 "
                  f"peBs-BVB-Infos/{VERSION}",
    "Accept-Language": "de-DE,de;q=0.9",
}


class QuellenFehler(Exception):
    """Eine Quelle hat nicht geantwortet oder etwas Unbrauchbares geliefert."""


class Quellen:
    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass

    async def _holen(self, url: str, *, als_json: bool, sekunden: int = 25) -> Any:
        host = urlparse(url).hostname or url
        sitzung = async_get_clientsession(self.hass)
        try:
            async with sitzung.get(url, headers=KOPF, timeout=aiohttp.ClientTimeout(total=sekunden)) as antwort:
                if antwort.status != 200:
                    raise QuellenFehler(f"{host}: Antwort {antwort.status}")
                if als_json:
                    return await antwort.json(content_type=None)
                return await antwort.text()
        except QuellenFehler:
            raise
        except (aiohttp.ClientError, asyncio.TimeoutError, ValueError) as err:
            raise QuellenFehler(f"{host}: {type(err).__name__} {err}".strip()) from err

    # OpenLigaDB
    async def ol_spiele(self, liga: str, saison: int) -> list[dict[str, Any]]:
        roh = await self._holen(f"{OPENLIGA_URL}/getmatchdata/{liga}/{saison}", als_json=True)
        if not isinstance(roh, list):
            raise QuellenFehler("OpenLigaDB: keine Spielliste")
        return roh

    async def ol_tabelle(self, liga: str, saison: int) -> list[dict[str, Any]]:
        roh = await self._holen(f"{OPENLIGA_URL}/getbltable/{liga}/{saison}", als_json=True)
        if not isinstance(roh, list):
            raise QuellenFehler("OpenLigaDB: keine Tabelle")
        return roh

    async def ol_vergleich(self, team1: int, team2: int) -> list[dict[str, Any]]:
        roh = await self._holen(f"{OPENLIGA_URL}/getmatchdata/{team1}/{team2}", als_json=True)
        return roh if isinstance(roh, list) else []

    # ESPN
    async def espn_tag(self, liga: str, tag: date) -> dict[str, Any]:
        roh = await self._holen(f"{ESPN_URL}/{liga}/scoreboard?dates={tag:%Y%m%d}&lang=de&region=de", als_json=True)
        return roh if isinstance(roh, dict) else {}

    async def espn_spiel(self, liga: str, event_id: str) -> dict[str, Any]:
        roh = await self._holen(f"{ESPN_URL}/{liga}/summary?event={event_id}&lang=de&region=de", als_json=True)
        if not isinstance(roh, dict):
            raise QuellenFehler("ESPN: keine Spieldaten")
        return roh

    # RSS
    async def text(self, url: str) -> str:
        return await self._holen(url, als_json=False)

    async def youtube(self, kanal_id: str) -> str:
        return await self._holen(YOUTUBE_RSS.format(kanal=kanal_id), als_json=False)

    async def youtube_oembed(self, video_id: str) -> tuple[int, dict[str, Any]]:
        """Titel und Kanal eines YouTube-Videos. Status 200 = einbettbar, 401/403 = Einbetten verboten,
        404/400 = gibt es nicht. Netzfehler → QuellenFehler."""
        url = YOUTUBE_OEMBED.format(id=video_id)
        sitzung = async_get_clientsession(self.hass)
        try:
            async with sitzung.get(url, headers=KOPF, timeout=aiohttp.ClientTimeout(total=15)) as antwort:
                status = int(antwort.status or 0)
                if status != 200:
                    return status, {}
                daten = await antwort.json(content_type=None)
                return status, daten if isinstance(daten, dict) else {}
        except (aiohttp.ClientError, asyncio.TimeoutError, ValueError) as err:
            raise QuellenFehler(f"YouTube: {type(err).__name__} {err}".strip()) from err

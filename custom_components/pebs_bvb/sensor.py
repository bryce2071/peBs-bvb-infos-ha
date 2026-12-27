"""Sensoren: nächstes Spiel (Anpfiff), kann ich es sehen?, Tabellenplatz, letztes Spiel – für Kacheln und Automationen."""

from __future__ import annotations

from typing import Any

from homeassistant.components.sensor import SensorDeviceClass, SensorEntity
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.device_registry import DeviceEntryType, DeviceInfo
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from . import logik
from .const import DOMAIN, NAME, SIGNAL_NEU, VERSION


def geraet(entry_id: str) -> DeviceInfo:
    return DeviceInfo(identifiers={(DOMAIN, entry_id)}, name=NAME, manufacturer="peBs", model="BVB-Infos",
                      entry_type=DeviceEntryType.SERVICE, sw_version=VERSION)


async def async_setup_entry(hass: HomeAssistant, entry: Any, async_add_entities: AddEntitiesCallback) -> None:
    kern = entry.runtime_data
    async_add_entities([NaechstesSpielSensor(kern, entry.entry_id), SehbarSensor(kern, entry.entry_id),
                        TabellenplatzSensor(kern, entry.entry_id), LetztesSpielSensor(kern, entry.entry_id),
                        UngeleseneNewsSensor(kern, entry.entry_id), NeuLetztesSpielSensor(kern, entry.entry_id)])


class _Basis(SensorEntity):
    _attr_has_entity_name = True
    _attr_should_poll = False

    def __init__(self, kern: Any, entry_id: str, schluessel: str) -> None:
        self._kern = kern
        self._attr_unique_id = f"{entry_id}_{schluessel}"
        self._attr_translation_key = schluessel
        self._attr_device_info = geraet(entry_id)
        self.entity_id = f"sensor.{DOMAIN}_{schluessel}"

    async def async_added_to_hass(self) -> None:
        self.async_on_remove(async_dispatcher_connect(self.hass, SIGNAL_NEU, self._neu))

    @callback
    def _neu(self) -> None:
        self.async_write_ha_state()

    @property
    def _naechstes(self) -> dict[str, Any]:
        return self._kern.ansicht.get("naechstes") or {}


def _tv_text(spiel: dict[str, Any]) -> list[str]:
    return [f"{t['sender']}{'' if t.get('sicher', True) else ' (vermutlich)'}" for t in spiel.get("tv") or []
            if t.get("live", True)]


class NaechstesSpielSensor(_Basis):
    _attr_icon = "mdi:soccer"
    _attr_device_class = SensorDeviceClass.TIMESTAMP

    def __init__(self, kern: Any, entry_id: str) -> None:
        super().__init__(kern, entry_id, "naechstes_spiel")

    @property
    def native_value(self) -> Any:
        return logik.zeit(self._naechstes.get("anpfiff"))

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        n = self._naechstes
        if not n:
            return {}
        return {"gegner": n.get("gegner"), "heimspiel": n.get("heimspiel"), "wettbewerb": n.get("wettbewerb"),
                "runde": n.get("runde"), "stadion": n.get("stadion"), "ort": n.get("ort"), "land": n.get("land"),
                "tv": _tv_text(n), "sehbar": (n.get("sehbar") or {}).get("wert"),
                "sendebeginn": n.get("sendebeginn"), "zustand": n.get("zustand")}


class SehbarSensor(_Basis):
    _attr_icon = "mdi:television-play"
    _attr_device_class = SensorDeviceClass.ENUM
    _attr_options = ["ja", "vielleicht", "nein", "unbekannt"]

    def __init__(self, kern: Any, entry_id: str) -> None:
        super().__init__(kern, entry_id, "sehbar")

    @property
    def native_value(self) -> str:
        return (self._naechstes.get("sehbar") or {}).get("wert") or "unbekannt"

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        s = self._naechstes.get("sehbar") or {}
        return {"ueber": s.get("ueber") or [], "text": s.get("text"), "spiel":
                f"{self._naechstes.get('heim')} – {self._naechstes.get('gast')}" if self._naechstes else None}


class TabellenplatzSensor(_Basis):
    _attr_icon = "mdi:format-list-numbered"

    def __init__(self, kern: Any, entry_id: str) -> None:
        super().__init__(kern, entry_id, "tabellenplatz")

    def _zeile(self) -> dict[str, Any]:
        tab = ((self._kern.ansicht.get("tabellen") or {}).get("bundesliga") or {}).get("zeilen") or []
        return next((z for z in tab if z.get("bvb")), {})

    @property
    def native_value(self) -> int | None:
        return self._zeile().get("platz")

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        z = self._zeile()
        return {k: z.get(k) for k in ("punkte", "spiele", "siege", "unentschieden", "niederlagen", "tore",
                                      "gegentore", "diff")} if z else {}


class LetztesSpielSensor(_Basis):
    _attr_icon = "mdi:scoreboard-outline"

    def __init__(self, kern: Any, entry_id: str) -> None:
        super().__init__(kern, entry_id, "letztes_spiel")

    @property
    def _letztes(self) -> dict[str, Any]:
        return self._kern.ansicht.get("letztes") or {}

    @property
    def native_value(self) -> str | None:
        e = self._letztes.get("ergebnis") or {}
        if e.get("bvb") is None:
            return None
        return f"{e['bvb']}:{e['gegner']}"

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        l = self._letztes
        if not l:
            return {}
        bester = l.get("bester") or {}
        return {"gegner": l.get("gegner"), "heimspiel": l.get("heimspiel"), "wettbewerb": l.get("wettbewerb"),
                "anpfiff": l.get("anpfiff"), "bester_spieler": bester.get("name"),
                "video": (l.get("video") or {}).get("url")}


class UngeleseneNewsSensor(_Basis):
    """Zähler am Reiter „News“ – auch für die Zahl im Menü."""

    _attr_icon = "mdi:newspaper-variant-outline"

    def __init__(self, kern: Any, entry_id: str) -> None:
        super().__init__(kern, entry_id, "ungelesene_news")

    @property
    def native_value(self) -> int:
        return (self._kern.ansicht.get("neu") or {}).get("news") or 0

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        a = self._kern.ansicht
        return {"wichtig": sum(n["ungelesen"] for n in a.get("news_highlights") or []),
                "neueste": [n["titel"] for n in a.get("news") or [] if n["ungelesen"]][:5],
                "sofort_fehler": (a.get("sofort") or {}).get("fehler") or ""}


class NeuLetztesSpielSensor(_Basis):
    """Zähler am Reiter „Letztes Spiel“: neue Videos, Noten, Berichte … der letzten Spiele."""

    _attr_icon = "mdi:new-box"

    def __init__(self, kern: Any, entry_id: str) -> None:
        super().__init__(kern, entry_id, "neu_letztes_spiel")

    @property
    def native_value(self) -> int:
        return (self._kern.ansicht.get("neu") or {}).get("letztes") or 0

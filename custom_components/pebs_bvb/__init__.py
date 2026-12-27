"""peBs BVB-Infos – alles zur ersten Herrenmannschaft von Borussia Dortmund in Home Assistant.

Nächstes Spiel mit „Kann ich es sehen?“ (Free-TV, Prime Video, eigene Abos), Sendebeginn, Ort und Land,
direktem Vergleich, Live-Statistik, Noten und Video nach dem Spiel, Spielplan, Tabellen, Torjäger und Scorer (Liga und
nur BVB), Kader mit Gesundheitszustand, Transfers und News. Karte ``custom:pebs-bvb-karte`` (wird automatisch auf
allen Dashboards geladen).

Selbst abgerufen (ohne Schlüssel): OpenLigaDB (Bundesliga), ESPN (Live-Daten), Google News und kicker (News), YouTube
(Videos der offiziellen Kanäle). Was sich nur mit einer Recherche sagen lässt, schreibt eine geplante Claude-Aufgabe
über die Dienste ``anweisung`` → ``offene_recherche`` → ``recherche_speichern``.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import voluptuous as vol
from homeassistant.components import frontend, websocket_api
from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import ConfigEntry, ConfigEntryState
from homeassistant.const import Platform
from homeassistant.core import HomeAssistant, ServiceCall, ServiceResponse, SupportsResponse, callback
from homeassistant.exceptions import ServiceValidationError, Unauthorized
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.typing import ConfigType

from .const import (
    DIENST_AKTUALISIEREN,
    DIENST_ANWEISUNG,
    DIENST_EINSTELLUNGEN,
    DIENST_GELESEN,
    DIENST_OFFENE_RECHERCHE,
    DIENST_RECHERCHE_SPEICHERN,
    DIENST_VIDEO_AUSBLENDEN,
    DIENST_VIDEO_HINZUFUEGEN,
    DOMAIN,
    KARTE_URL,
    NAME,
    NUR_ADMIN,
    NUR_ANTWORT,
    SIGNAL_NEU,
    SPEICHER_SCHLUESSEL,
    SPEICHER_SOFORT,
    SPEICHER_VERSION,
    STATIC_URL,
    WS_ABO,
    WS_DATEN,
    WS_SOFORT,
)
from .kern import BvbKern

PLATFORMS = [Platform.SENSOR]
CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)
DIENSTE = (DIENST_ANWEISUNG, DIENST_OFFENE_RECHERCHE, DIENST_RECHERCHE_SPEICHERN, DIENST_AKTUALISIEREN,
           DIENST_EINSTELLUNGEN, DIENST_VIDEO_AUSBLENDEN, DIENST_VIDEO_HINZUFUEGEN, DIENST_GELESEN)
# Geprüft wird im Kern selbst (die Recherche ist ein verschachteltes Objekt).
_DIENST_SCHEMA = vol.Schema({}, extra=vol.ALLOW_EXTRA)

type BvbConfigEntry = ConfigEntry[BvbKern]


def _geladen(hass: HomeAssistant) -> BvbKern | None:
    for eintrag in hass.config_entries.async_entries(DOMAIN):
        if eintrag.state is ConfigEntryState.LOADED:
            return eintrag.runtime_data
    return None


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Dienste und Websocket-Befehle einmalig anmelden (sie greifen auf den geladenen Eintrag zu)."""

    async def _ausfuehren(call: ServiceCall) -> ServiceResponse:
        kern = _geladen(hass)
        if kern is None:
            raise ServiceValidationError(f"{NAME} ist nicht eingerichtet oder noch nicht geladen.")
        if call.service in NUR_ADMIN and call.context.user_id:
            benutzer = await hass.auth.async_get_user(call.context.user_id)
            if not (benutzer and benutzer.is_admin):
                raise Unauthorized(context=call.context)
        return await kern.async_dienst(call.service, dict(call.data))

    for name in DIENSTE:
        hass.services.async_register(
            DOMAIN, name, _ausfuehren, schema=_DIENST_SCHEMA,
            supports_response=SupportsResponse.ONLY if name in NUR_ANTWORT else SupportsResponse.OPTIONAL,
        )
    websocket_api.async_register_command(hass, ws_daten)
    websocket_api.async_register_command(hass, ws_abonnieren)
    websocket_api.async_register_command(hass, ws_sofort)
    return True


@websocket_api.websocket_command({vol.Required("type"): WS_DATEN})
@callback
def ws_daten(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    kern = _geladen(hass)
    if kern is None:
        connection.send_error(msg["id"], "nicht_geladen", f"{NAME} ist nicht eingerichtet oder noch nicht geladen.")
        return
    connection.send_result(msg["id"], kern.ansicht)


@websocket_api.websocket_command({vol.Required("type"): WS_ABO})
@callback
def ws_abonnieren(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """Meldet der Karte jede Änderung (die Karte holt dann die Daten neu)."""

    @callback
    def neu() -> None:
        connection.send_message(websocket_api.event_message(msg["id"], {"neu": True}))

    connection.subscriptions[msg["id"]] = async_dispatcher_connect(hass, SIGNAL_NEU, neu)
    connection.send_result(msg["id"])


@websocket_api.websocket_command({vol.Required("type"): WS_SOFORT, vol.Optional("token"): str, vol.Optional("url"): str,
                                  vol.Optional("token_entfernen"): bool})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_sofort(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """Sofort-Start einrichten: Token und Adresse der geplanten Claude-Aufgabe. Bewusst kein Dienst – Dienstaufrufe
    landen im Ereignisverlauf, der Token soll das nicht."""
    kern = _geladen(hass)
    if kern is None:
        connection.send_error(msg["id"], "nicht_geladen", f"{NAME} ist nicht eingerichtet oder noch nicht geladen.")
        return
    fehler = await kern.async_sofort_setzen(token=msg.get("token"), url=msg.get("url"),
                                            token_entfernen=bool(msg.get("token_entfernen")))
    if fehler:
        connection.send_error(msg["id"], "ungueltig", fehler)
        return
    connection.send_result(msg["id"], kern.ansicht.get("sofort") or {})


async def async_setup_entry(hass: HomeAssistant, entry: BvbConfigEntry) -> bool:
    kern = BvbKern(hass, entry)
    await kern.async_laden()
    entry.runtime_data = kern
    entry.async_on_unload(kern.async_stop)
    await _karte_anmelden(hass)
    entry.async_on_unload(lambda: _karte_abmelden(hass))
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    await kern.async_start()
    return True


async def async_unload_entry(hass: HomeAssistant, entry: BvbConfigEntry) -> bool:
    return await hass.config_entries.async_unload_platforms(entry, PLATFORMS)


async def async_remove_entry(hass: HomeAssistant, entry: BvbConfigEntry) -> None:
    from homeassistant.helpers.storage import Store  # noqa: PLC0415

    await Store(hass, SPEICHER_VERSION, SPEICHER_SCHLUESSEL).async_remove()
    await Store(hass, SPEICHER_VERSION, SPEICHER_SOFORT).async_remove()  # Token und Adresse des Sofort-Starts


async def _karte_anmelden(hass: HomeAssistant) -> None:
    """Karte ausliefern und auf allen Dashboards laden (keine Dashboard-Ressource nötig)."""
    merker = hass.data.setdefault(DOMAIN, {})
    if not merker.get("statisch"):
        await hass.http.async_register_static_paths(
            [StaticPathConfig(STATIC_URL, str(Path(__file__).parent / "frontend"), True)]
        )
        merker["statisch"] = True
    frontend.add_extra_js_url(hass, KARTE_URL)
    merker["karte"] = True


def _karte_abmelden(hass: HomeAssistant) -> None:
    merker = hass.data.setdefault(DOMAIN, {})
    if merker.pop("karte", False):
        frontend.remove_extra_js_url(hass, KARTE_URL)

#!/usr/bin/env bash
# Jeden krok na Google Play podle proměnných CO, STOPA, ODKUD, KOD, STAV, POZNAMKY (spouští .github/workflows/play.yml)
set -euo pipefail
G=${GRADLE:-gradle}
P=app/src/main/play
CS=$P/listings/cs-CZ

# uzavřený test hodinek se v Play Console jmenuje Hodinky1 (stopa wear:alpha neexistuje)
hodinky() { if [ "$1" = alpha ]; then echo "wear:${WEAR_ALPHA:-Hodinky1}"; else echo "wear:$1"; fi; }

poznamky() {
  if [ -n "${POZNAMKY:-}" ]; then printf '%s\n' "$POZNAMKY" > "$1/src/main/play/release-notes/cs-CZ/default.txt"; fi
}

# stáhne současný záznam z Play do složky $1; naše texty v repozitáři přitom zůstanou
stahnout() {
  local zaloha; zaloha=$(mktemp -d)
  cp -r "$P/." "$zaloha/"
  local ok=0
  $G --no-daemon :app:bootstrapReleaseListing --listings || ok=$?
  mkdir -p "$1"; if [ -d "$P/listings" ]; then cp -r "$P/listings/." "$1/"; fi
  rm -rf "$P"; mkdir -p "$P"; cp -r "$zaloha/." "$P/"
  return $ok
}

case "$CO" in
  "zkouška spojení"*)
    D=$(mktemp -d); stahnout "$D"
    echo "Spojení s Google Play funguje. Jazyky záznamu: $(ls "$D" | tr '\n' ' ')"
    echo "Název v obchodě: $(cat "$D/cs-CZ/title.txt" 2>/dev/null || echo '(žádný)')"
    exit 0
    ;;
  "popis v obchodě")
    D=$(mktemp -d); stahnout "$D"
    # Play přepisuje celý záznam najednou: název a video, které už v obchodě jsou, zachovat
    for f in title.txt video-url.txt; do
      if [ -s "$D/cs-CZ/$f" ]; then cp "$D/cs-CZ/$f" "$CS/$f"; fi
    done
    for j in $(ls "$D"); do
      if [ "$j" != cs-CZ ]; then echo "::warning::Záznam v jazyce $j se nemění. Doplňte do něj odkazy na zdroje a prohlášení, nebo ho odeberte."; fi
    done
    $G --no-daemon :app:publishReleaseListing
    ;;
  "telefon: nový balíček")
    poznamky app
    MHDGO_VERSION_CODE=$KOD $G --no-daemon :app:publishReleaseBundle --track "$STOPA" --release-status "$STAV" ;;
  "hodinky: nový balíček")
    poznamky wear
    MHDGO_VERSION_CODE=$KOD $G --no-daemon :wear:publishReleaseBundle --track "$(hodinky "$STOPA")" --release-status "$STAV" ;;
  "telefon: posunout"*)
    poznamky app
    $G --no-daemon :app:promoteReleaseArtifact --from-track "$ODKUD" --promote-track "$STOPA" --release-status "$STAV" ;;
  "hodinky: posunout"*)
    poznamky wear
    $G --no-daemon :wear:promoteReleaseArtifact --from-track "$(hodinky "$ODKUD")" --promote-track "$(hodinky "$STOPA")" --release-status "$STAV" ;;
  *) echo "::error::Neznámá volba: $CO"; exit 1 ;;
esac
echo "::notice::Hotovo. Zkontrolujte Play Console → Přehled publikování; pokud tam změny čekají, klikněte na Odeslat změny ke kontrole."

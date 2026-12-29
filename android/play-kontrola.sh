#!/usr/bin/env bash
# Kontrola zadání pro .github/workflows/play.yml (rychlá, ještě před sestavením)
set -euo pipefail
chyba() { echo "::error::$1"; exit 1; }
[ "${HAS_SA:-}" = true ] || chyba "Chybí tajemství PLAY_SERVICE_ACCOUNT (návod: android/GOOGLE-PLAY.md, část J)."
case "$CO" in
  *"nový balíček")
    [ "${HAS_KEY:-}" = true ] || chyba "Chybí tajemství MHDGO_KEYSTORE_B64."
    [[ "$KOD" =~ ^[1-9][0-9]{0,8}$ ]] || chyba "Vyplňte číslo verze (kod), jen číslice."
    if [[ "$CO" == telefon* ]]; then
      [ "$KOD" -lt 100000 ] || chyba "Číslo verze telefonu musí být menší než 100000, vyšší patří hodinkám."
    else
      [ "$KOD" -ge 100000 ] || chyba "Číslo verze hodinek musí být 100000 nebo víc."
    fi ;;
  *"posunout vydání"*)
    [ "$STOPA" != "$ODKUD" ] || chyba "Cílová a výchozí stopa jsou stejné." ;;
esac
[ "${#POZNAMKY}" -le 500 ] || chyba "Poznámky mají ${#POZNAMKY} znaků, nejvýš může být 500."
echo "Zadání je v pořádku: $CO"

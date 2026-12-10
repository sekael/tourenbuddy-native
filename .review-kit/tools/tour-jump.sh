#!/usr/bin/env bash
# Profil → App-Tour anzeigen → row "$1"; screenshot .review/impl/$2.png
s=$(dirname "$0")/../sim
$s tap x=330 y=820 >/dev/null; sleep 1.2
for i in 1 2 3; do
  y=$($s tree | grep -o 'Button \\"App-Tour anzeigen\\" @[0-9]*,[0-9]*' | sed 's/.*,//')
  [ -n "$y" ] && [ "$y" -lt 760 ] && break
  $s drag x=200 y=650 dx=0 dy=-300 >/dev/null; sleep 0.8
done
$s tap x=200 y=$((y+20)) >/dev/null; sleep 1.5
for i in 1 2 3; do
  y=$($s tree | grep -o "Button \\\\\"$1[^@]*@[0-9]*,[0-9]*" | head -1 | sed 's/.*,//')
  [ -n "$y" ] && [ "$y" -lt 780 ] && break
  $s drag x=200 y=650 dx=0 dy=-300 >/dev/null; sleep 0.8
done
$s tap x=200 y=$((y+25)) >/dev/null; sleep 2
$s shot name=impl/$2 | tail -1

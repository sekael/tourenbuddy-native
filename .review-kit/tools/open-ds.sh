#!/usr/bin/env bash
# Profil → Datenschutz → the "Einige davon" paragraph; screenshot to .review/impl/$1.png
s=$(dirname "$0")/../sim
$s drag x=200 y=650 dx=0 dy=-500 >/dev/null; sleep 1
y=$($s tree | grep -o 'Button \\"Datenschutz\\" @[0-9]*,[0-9]*' | sed 's/.*,//')
$s tap x=200 y=$((y+20)) >/dev/null; sleep 1.5
for i in 1 2 3 4; do
  $s tree | grep -q 'StaticText \\"Einige davon[^@]*@[0-9]*,[1-6][0-9][0-9]' && break
  $s drag x=200 y=700 dx=0 dy=-350 >/dev/null; sleep 0.7
done
$s tree | grep -o 'StaticText \\"Einige davon[^@]*@[0-9,x]*' | sed 's/.*@/@/'
$s shot name=impl/$1 | tail -1

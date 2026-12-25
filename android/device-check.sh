#!/bin/bash
# 仮想端末にアプリを入れ、起動・1発・戻るを確かめる
set -eu
mkdir -p shots
P=jp.techgym.hanabi
adb install -r "$(find out -name '*debug.apk' | head -1)"
adb logcat -c
adb shell am start -W -n $P/.MainActivity
sleep 15
shot() { adb exec-out screencap -p > "shots/$1.png"; }
size=$(adb shell wm size | grep -oE '[0-9]+x[0-9]+' | tail -1); W=${size%x*}; H=${size#*x}
shot 1-title
# 画面の部品の位置は表示の大きさから求める（はじめる＝下から4番目のボタン）
adb shell uiautomator dump /sdcard/ui.xml >/dev/null || true
adb pull /sdcard/ui.xml shots/ui.xml >/dev/null || true
at=$(python3 - <<'PY'
import re
s=open('shots/ui.xml',encoding='utf8').read()
m=re.search(r'text="(?:Start|はじめる)"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"',s)
print((int(m[1])+int(m[3]))//2,(int(m[2])+int(m[4]))//2) if m else print('')
PY
)
echo "start button: ${at:-not found}"
[ -n "$at" ]
adb shell input tap $at
sleep 3; shot 2-aim
adb shell input swipe $((W/2)) $((H*3/4)) $((W/2)) $((H*3/4)) 2000
sleep 2; shot 3-rise
sleep 2; shot 4-burst
sleep 4; shot 5-next
adb shell input keyevent BACK; sleep 3; shot 6-back-to-title
adb shell pidof $P
adb shell input keyevent BACK; sleep 3
if adb shell dumpsys activity activities | grep -E 'ResumedActivity' | grep -q $P; then echo 'back did not exit'; exit 1; fi
adb logcat -d | grep -E "chromium|AndroidRuntime|$P" > shots/log.txt || true
! grep -E 'FATAL EXCEPTION|Uncaught' shots/log.txt

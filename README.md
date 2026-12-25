# Klínovec Ski Tracker (Android APK v1.3.0)

Mobilní aplikace pro záznam sjezdového lyžování na Klínovci se senzorovou fúzí (**GPS + Gyroskop + Akcelerometr + Gravitace + volitelně Barometr**), okamžitým vyhodnocením všech **11 rychlostních úseků** hned po dojezdu a exportem do Stravy.

## Co aplikace umí (v1.3.0)
- **GPS + IMU na pozadí v kapse (`ForegroundService`):** měří 1 Hz GPS společně s gyroskopem, akcelerometrem a gravitací (50 Hz při sjezdu, automatický úsporný režim na lanovce) i se zamčeným displejem.
- **Konec falešných startů na lanovce (Lift-Lock + směrová kontrola + kontrola středu):** brány sepnou jen při reálném sjezdu správným směrem a s průjezdem středem sjezdovky (přesnost času kolem ±1 s oproti Stravě).
- **Senzorová telemetrie:** živé i sektorové přetížení **G-síla**, počítání **oblouků** z gyroskopu nezávisle na poloze telefonu v kapse, index vibrací/tvrdosti sjezdovky a export plné **IMU JSON** telemetrie.
- **Všech 11 sjezdových úseků Klínovce:** Pařezovka (4), Přemostěná (2), Turistická (3) a Dámská (2).
- **Export do Stravy:** uloží validní `.gpx` (`AlpineSki`) do Stažených souborů a rovnou otevře nahrání na Stravu (`https://www.strava.com/upload/select`).

## Stažení Android APK
Nejnovější verzi `.apk` najdeš v sekci **Releases** tohoto repozitáře.

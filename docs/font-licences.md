# Font licences

Every font bundled in `backend/fonts/` is free to use, embed and redistribute, including in exported videos.
The full licence text for each family sits next to the font files as `backend/fonts/LICENSE-<Family>.txt`
(copied from the google/fonts repository). OFL = SIL Open Font License 1.1, Apache = Apache License 2.0.
Fonts a user imports themselves (`user-fonts.json`) stay under their own licence.

| Family | Font file(s) | Licence | Copyright holder | Licence file |
|---|---|---|---|---|
| Anton | `Anton-Regular.ttf` | OFL | The Anton Project Authors | `LICENSE-Anton.txt` |
| Archivo Black | `ArchivoBlack-Regular.ttf` | OFL | The Archivo Black Project Authors | `LICENSE-ArchivoBlack.txt` |
| Baloo Thambi 2 | `BalooThambi2.ttf`, `BalooThambi2-ExtraBold.ttf` | OFL | The Baloo 2 Project Authors | `LICENSE-BalooThambi2.txt` |
| Bangers | `Bangers-Regular.ttf` | OFL | The Bangers Project Authors | `LICENSE-Bangers.txt` |
| Bebas Neue | `BebasNeue-Regular.ttf` | OFL | Dharma Type | `LICENSE-BebasNeue.txt` |
| Catamaran | `Catamaran.ttf`, `Catamaran-ExtraBold.ttf` | OFL | The Catamaran Authors | `LICENSE-Catamaran.txt` |
| Hind Madurai | `HindMadurai-Bold.ttf` | OFL | Indian Type Foundry | `LICENSE-HindMadurai.txt` |
| Inter | `Inter.ttf`, `Inter-ExtraBold.ttf` | OFL | The Inter Project Authors | `LICENSE-Inter.txt` |
| Kaushan Script | `KaushanScript-Regular.ttf` | OFL | Pablo Impallari | `LICENSE-KaushanScript.txt` |
| Lilita One | `LilitaOne-Regular.ttf` | OFL | Juan Montoreano | `LICENSE-LilitaOne.txt` |
| Luckiest Guy | `LuckiestGuy-Regular.ttf` | Apache 2.0 | Astigmatic | `LICENSE-LuckiestGuy.txt` |
| Montserrat (and Black Italic) | `Montserrat.ttf`, `Montserrat-ExtraBold.ttf`, `MontserratBlackItalic.ttf` | OFL | The Montserrat Project Authors | `LICENSE-Montserrat.txt` |
| Mukta Malar | `MuktaMalar-ExtraBold.ttf` | OFL | Ek Type | `LICENSE-MuktaMalar.txt` |
| Oswald | `Oswald.ttf`, `Oswald-Bold.ttf` | OFL | The Oswald Project Authors | `LICENSE-Oswald.txt` |
| Pacifico | `Pacifico-Regular.ttf` | OFL | The Pacifico Project Authors | `LICENSE-Pacifico.txt` |
| Permanent Marker | `PermanentMarker-Regular.ttf` | Apache 2.0 | Font Diner | `LICENSE-PermanentMarker.txt` |
| Poppins (and Black Italic) | `Poppins-ExtraBold.ttf`, `PoppinsBlackItalic.ttf` | OFL | The Poppins Project Authors | `LICENSE-Poppins.txt` |
| Righteous | `Righteous-Regular.ttf` | OFL | Brian J. Bonislawsky (Astigmatic) | `LICENSE-Righteous.txt` |
| Rubik | `Rubik.ttf`, `Rubik-ExtraBold.ttf` | OFL | The Rubik Project Authors | `LICENSE-Rubik.txt` |
| Tinos (Regular, Italic) | `Tinos-Regular.ttf`, `Tinos-Italic.ttf` (family renamed "Tinos Italic") | OFL | The Tinos Project Authors | `LICENSE-Tinos.txt` |
| Gelasio | `Gelasio-Regular.ttf` (static 400 made from the variable font) | OFL | The Gelasio Project Authors | `LICENSE-Gelasio.txt` |

Notes
- `Montserrat-ExtraBold.ttf`, `Poppins-ExtraBold.ttf`, `Inter-ExtraBold.ttf`, `Oswald-Bold.ttf`, `Rubik-ExtraBold.ttf`, `Catamaran-ExtraBold.ttf` and `BalooThambi2-ExtraBold.ttf` are static weights made from the same families (`backend/scripts/fetch_fonts.py`), so they fall under the same licence.
- The two Apache fonts come from the `apache/` folder of google/fonts; their copyright holders are as listed there (Luckiest Guy: Astigmatic, Permanent Marker: Font Diner). Check the font files' name tables if you need the exact notice.
- The premium / stacked caption renderer loads its own copies from `assets/fonts/` (registered via `assets/fonts/manifest.json`, families in `shared/premiumPresets.ts` FONT_FILES). Stacked-caption lines can use every family there:

| Family (canvas renderer) | Styles | Licence | Copyright holder |
|---|---|---|---|
| Tinos | Regular, Italic, Bold, Bold Italic | OFL (google/fonts `ofl/tinos`) | The Tinos Project Authors |
| Gelasio | Regular | OFL | The Gelasio Project Authors |
| Anton | Regular | OFL | The Anton Project Authors |
| Instrument Serif | Italic | OFL | The Instrument Serif Project Authors |
| Bebas Neue | Regular | OFL | Dharma Type |
| Archivo Black | Regular | OFL | The Archivo Black Project Authors |
| Montserrat, Poppins, Inter | as listed in FONT_FILES | OFL | their Project Authors |

- Playfair Display is not bundled, so it is not offered.
- `LICENSE-Tinos.txt`: google/fonts has no OFL.txt for Tinos, so `fetch_fonts.py` writes the standard OFL 1.1 text with the copyright line from Tinos' METADATA.pb.

## System fonts (not bundled)
Times New Roman and Impact are NOT free and are never bundled, copied or redistributed. When fontconfig finds them
installed on the user's own computer (`backend/services/system_fonts.py`, `render/overlayCore.ts`), they are listed
under "System fonts" and read in place from their installed file for the local preview and export.

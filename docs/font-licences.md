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

Notes
- `Montserrat-ExtraBold.ttf`, `Poppins-ExtraBold.ttf`, `Inter-ExtraBold.ttf`, `Oswald-Bold.ttf`, `Rubik-ExtraBold.ttf`, `Catamaran-ExtraBold.ttf` and `BalooThambi2-ExtraBold.ttf` are static weights made from the same families (`backend/scripts/fetch_fonts.py`), so they fall under the same licence.
- The two Apache fonts come from the `apache/` folder of google/fonts; their copyright holders are as listed there (Luckiest Guy: Astigmatic, Permanent Marker: Font Diner). Check the font files' name tables if you need the exact notice.
- The premium caption renderer also loads fonts from `assets/fonts/` (Instrument Serif and others); those are not covered here.

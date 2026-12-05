"""Generate the built-in sound-effect pack with FFmpeg (no downloads).

Every sound is synthesised from noise / sine maths below, so it is original
work released as CC0 (see assets/sfx/LICENSES.md). Safe to re-run.
"""
import json
import subprocess
from pathlib import Path

OUT = Path(__file__).resolve().parents[2] / "assets" / "sfx"
OUT.mkdir(parents=True, exist_ok=True)

# id: (label, duration seconds, ffmpeg -filter_complex producing [a])
SFX = {
    "whoosh": ("Whoosh", 0.8, "anoisesrc=color=pink:duration=0.8:amplitude=0.9,bandpass=f=900:w=1600,"
               "afade=t=in:d=0.35:curve=exp,afade=t=out:st=0.4:d=0.4,volume=2.2[a]"),
    "swoosh": ("Swoosh", 0.45, "anoisesrc=color=white:duration=0.45:amplitude=0.7,highpass=f=1500,lowpass=f=6000,"
               "afade=t=in:d=0.18,afade=t=out:st=0.2:d=0.25,volume=1.6[a]"),
    "pop": ("Pop", 0.18, "aevalsrc='0.9*sin(2*PI*(380+2600*exp(-38*t))*t)*exp(-26*t)':d=0.18:s=48000[a]"),
    "click": ("Click", 0.05, "aevalsrc='0.9*(random(0)-0.5)*exp(-320*t)+0.4*sin(2*PI*2200*t)*exp(-240*t)':d=0.05:s=48000[a]"),
    "ding": ("Ding", 1.4, "aevalsrc='0.55*sin(2*PI*1320*t)*exp(-3.5*t)+0.25*sin(2*PI*2640*t)*exp(-6*t)+0.12*sin(2*PI*3960*t)*exp(-9*t)':d=1.4:s=48000[a]"),
    "riser": ("Riser", 2.0, "aevalsrc='0.35*sin(2*PI*(180+520*t*t)*t)*min(1,t/1.8)':d=2:s=48000[s];"
              "anoisesrc=color=white:duration=2:amplitude=0.25,highpass=f=2500,afade=t=in:d=1.9:curve=exp[n];"
              "[s][n]amix=inputs=2:normalize=0,afade=t=out:st=1.92:d=0.08[a]"),
    "impact": ("Impact", 1.2, "aevalsrc='0.95*sin(2*PI*(48+140*exp(-9*t))*t)*exp(-2.8*t)':d=1.2:s=48000[b];"
               "anoisesrc=color=brown:duration=0.35:amplitude=0.8,lowpass=f=900,afade=t=out:d=0.35[n];"
               "[b][n]amix=inputs=2:normalize=0,volume=1.3[a]"),
    "shutter": ("Camera shutter", 0.3, "aevalsrc='0.8*(random(0)-0.5)*(exp(-180*t)+(gt(t,0.11))*exp(-180*(t-0.11)))':d=0.3:s=48000,"
                "highpass=f=900[a]"),
}

manifest = []
for sid, (label, dur, graph) in SFX.items():
    dst = OUT / f"{sid}.mp3"
    if not dst.exists():
        raw = OUT / f".{sid}.wav"
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-filter_complex", graph, "-map", "[a]", "-ac", "2", "-ar", "48000",
                        str(raw)], check=True)
        # Normalise every sound to a -3 dB peak so the pack has even levels.
        err = subprocess.run(["ffmpeg", "-i", str(raw), "-af", "volumedetect", "-f", "null", "-"], capture_output=True, text=True).stderr
        peak = float(err.split("max_volume:")[1].split("dB")[0])
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(raw), "-af", f"volume={-3 - peak:.2f}dB",
                        "-c:a", "libmp3lame", "-q:a", "3", str(dst)], check=True)
        raw.unlink()
    manifest.append({"id": sid, "label": label, "file": dst.name, "duration": dur})
    print("ok   ", dst.name)
(OUT / "manifest.json").write_text(json.dumps(manifest, indent=2))
(OUT / "LICENSES.md").write_text(
    "# Sound effects licence\n\n"
    "All sounds in this folder were synthesised from scratch with FFmpeg (noise generators and sine maths) by\n"
    "`backend/scripts/make_sfx.py`. No third-party recordings are used.\n\n"
    "They are dedicated to the public domain under **CC0 1.0 Universal**\n"
    "(https://creativecommons.org/publicdomain/zero/1.0/): use them for anything, no attribution needed.\n\n"
    "| File | Sound | Source | Licence |\n|---|---|---|---|\n"
    + "".join(f"| {m['file']} | {m['label']} | generated (make_sfx.py) | CC0 1.0 |\n" for m in manifest)
)

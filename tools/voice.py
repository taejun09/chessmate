import json, pathlib, subprocess, sys
import numpy as np
from supertonic import TTS

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'public/voice'
RADIO = 'highpass=f=380,lowpass=f=3300,acompressor=threshold=0.06:ratio=8:attack=3:release=80:makeup=4,asoftclip=type=tanh:threshold=0.7'
ROOM = 'highpass=f=70,bass=g=3:f=140,acompressor=threshold=0.12:ratio=3:makeup=1.6,aecho=0.9:0.5:23|41:0.16|0.09'
DESK = 'highpass=f=140,treble=g=2:f=5000,acompressor=threshold=0.12:ratio=3:makeup=1.5,aecho=0.9:0.4:31:0.1'
CAST = {
    'desk': ('관제사', 'F3', 1.05, DESK, 0), 'aim': ('관제사', 'M4', 0.95, DESK, 0),
    'chief': ('사령관', 'M2', 1.0, ROOM, 0), 'pilot': ('보라매 1번기', 'M3', 0.98, RADIO, 0.012),
}
LINES = {
    'id1': ('desk', '표적 한 개 식별! 좌표를 확인합니다.'), 'id2': ('desk', '표적 두 개 식별! 좌표를 확인합니다.'), 'id3': ('desk', '표적 세 개 식별! 좌표를 확인합니다.'),
    'aim_p': ('aim', '폰! 조준 완료!'), 'aim_n': ('aim', '나이트! 조준 완료!'), 'aim_b': ('aim', '비숍! 조준 완료!'), 'aim_r': ('aim', '룩! 조준 완료!'), 'aim_q': ('aim', '퀸! 조준 완료!'),
    'ready': ('desk', '전 표적 조준 완료! 공격 승인을 요청합니다!'), 'go': ('desk', '전 표적 조준 완료! 출격!'),
    'order': ('chief', '공격을 승인한다. 보라매 편대, 출격하라!'),
    'roger': ('pilot', '필승! 보라매 하나, 표적 확인. 진입합니다!'), 'drop': ('pilot', '투하! 투하! 투하!'),
    'done': ('desk', '표적 격추 확인! 임무 완료!'),
}

def trim(w, sr):
    w = np.squeeze(w).astype(np.float32)
    loud = np.flatnonzero(np.abs(w) > 0.02 * np.abs(w).max())
    return w[max(0, loud[0] - int(0.03 * sr)):loud[-1] + int(0.09 * sr)]

def main():
    tts = TTS(model_dir=sys.argv[1], auto_download=False) if len(sys.argv) > 1 else TTS()
    OUT.mkdir(exist_ok=True)
    table = {}
    for key, (who, text) in LINES.items():
        name, voice, speed, chain, hiss = CAST[who]
        wav, _ = tts.synthesize(text, tts.get_voice_style(voice_name=voice), total_steps=12, speed=speed, lang='ko')
        wav, sr = trim(wav, tts.sample_rate), tts.sample_rate
        if hiss:
            wav = np.concatenate([np.zeros(int(0.12 * sr)), wav, np.zeros(int(0.12 * sr))])
            wav = (wav + np.random.default_rng(1).normal(0, hiss, len(wav))).astype(np.float32)
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'f32le', '-ar', str(sr), '-ac', '1', '-i', '-', '-af', chain + ',loudnorm=I=-15:TP=-1.5:LRA=7', '-ar', '44100', '-b:a', '96k', str(OUT / f'{key}.mp3')], input=np.asarray(wav, np.float32).tobytes(), check=True)
        table[key] = {'who': name, 'text': text, 'sec': round(len(wav) / sr, 2)}
        print(key, table[key]['sec'], text)
    body = ',\n'.join(f"  {k}: {json.dumps(v, ensure_ascii=False)}" for k, v in table.items())
    (ROOT / 'public/voice.js').write_text(f'// tools/voice.py 가 만든 대사 목록 (Supertonic 3 합성 음성). sec = 길이(초)\nexport const LINES = {{\n{body},\n}};\n')

main()

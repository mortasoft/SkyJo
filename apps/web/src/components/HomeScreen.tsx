import { useState, type FormEvent } from 'react';
import { BookOpen, Bot, Globe, Play, Users, X } from 'lucide-react';
import { useI18n } from '../i18n';
import { sound } from '../sound';
import { AudioControls } from './AudioControls';

export interface SoloGameConfig {
  botCount: number;
  difficulty: 'casual' | 'tactical' | 'mixed';
  targetScore: number;
}

interface HomeScreenProps {
  initialName: string;
  initialRoomCode: string;
  error: string | null;
  busy: boolean;
  musicEnabled: boolean;
  sfxEnabled: boolean;
  onToggleMusic: () => void;
  onToggleSfx: () => void;
  onCreateRoom: (name: string) => void;
  onPlaySoloBots: (name: string, config: SoloGameConfig) => void;
  onJoinRoom: (name: string, code: string) => void;
  onOpenRules: () => void;
}

const BOT_COUNT_OPTIONS = [1, 2, 3, 4, 5, 6, 7];
const TARGET_PRESETS = [50, 100];

export function HomeScreen({
  initialName,
  initialRoomCode,
  error,
  busy,
  musicEnabled,
  sfxEnabled,
  onToggleMusic,
  onToggleSfx,
  onCreateRoom,
  onPlaySoloBots,
  onJoinRoom,
  onOpenRules,
}: HomeScreenProps) {
  const { t, lang, setLang } = useI18n();
  const [name, setName] = useState(initialName);
  const [roomCode, setRoomCode] = useState(initialRoomCode);
  const [localError, setLocalError] = useState<string | null>(null);
  const [showSoloModal, setShowSoloModal] = useState(false);
  const [soloBotCount, setSoloBotCount] = useState(3);
  const [soloDifficulty, setSoloDifficulty] = useState<SoloGameConfig['difficulty']>('mixed');
  const [soloTargetScore, setSoloTargetScore] = useState(100);

  const requireName = (): string | null => {
    const trimmed = name.trim();
    if (!trimmed) {
      setLocalError(t('enterNickname'));
      return null;
    }
    setLocalError(null);
    return trimmed;
  };

  const handleCreate = () => {
    const valid = requireName();
    if (!valid) return;
    sound.uiClick();
    onCreateRoom(valid);
  };

  const handleOpenSolo = () => {
    const valid = requireName();
    if (!valid) return;
    sound.uiClick();
    setShowSoloModal(true);
  };

  const handleConfirmSolo = () => {
    const valid = requireName();
    if (!valid) return;
    sound.uiClick();
    setShowSoloModal(false);
    onPlaySoloBots(valid, {
      botCount: soloBotCount,
      difficulty: soloDifficulty,
      targetScore: soloTargetScore,
    });
  };

  const handleJoin = (e: FormEvent) => {
    e.preventDefault();
    const valid = requireName();
    if (!valid) return;
    const code = roomCode.trim().toUpperCase();
    if (code.length !== 4) {
      setLocalError(t('enterRoomCode'));
      return;
    }
    onJoinRoom(valid, code);
  };

  const displayError = localError ?? error;

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4">
      <div className="absolute top-4 right-4 flex items-center gap-2">
        <AudioControls
          musicEnabled={musicEnabled}
          sfxEnabled={sfxEnabled}
          onToggleMusic={onToggleMusic}
          onToggleSfx={onToggleSfx}
        />
        <button
          type="button"
          onClick={onOpenRules}
          className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/80 px-3 py-2 text-xs font-bold text-slate-300 hover:border-slate-700 hover:text-white transition"
        >
          <BookOpen className="h-3.5 w-3.5" />
          {t('rules')}
        </button>
        <button
          type="button"
          onClick={() => setLang(lang === 'es' ? 'en' : 'es')}
          className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/80 px-3 py-2 text-xs font-bold uppercase text-slate-300 hover:border-slate-700 hover:text-white transition"
        >
          <Globe className="h-3.5 w-3.5" />
          {lang}
        </button>
      </div>

      <div className="w-full max-w-sm">
        <div className="mb-7 text-center">
          <div className="mx-auto mb-4 flex items-center justify-center gap-1.5">
            <span className="flex h-11 w-9 -rotate-6 items-center justify-center rounded-lg border-2 border-blue-200/80 bg-gradient-to-br from-blue-600 to-blue-900 text-sm font-black text-white shadow-lg">
              -2
            </span>
            <span className="flex h-12 w-10 items-center justify-center rounded-lg border-2 border-emerald-200 bg-gradient-to-br from-emerald-400 to-green-600 text-base font-black text-white shadow-lg">
              2
            </span>
            <span className="flex h-11 w-9 rotate-6 items-center justify-center rounded-lg border-2 border-rose-200 bg-gradient-to-br from-rose-500 to-red-700 text-sm font-black text-white shadow-lg">
              12
            </span>
          </div>
          <h1 className="text-4xl font-black tracking-tight text-white">
            Sky<span className="text-sky-400">Jo</span>
          </h1>
          <p className="mt-1.5 text-sm text-slate-400">{t('appSubtitle')}</p>
        </div>

        <div className="rounded-3xl border border-slate-800 bg-slate-900/85 p-5 shadow-2xl backdrop-blur-md">
          <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-400">
            {t('nickname')}
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={20}
            placeholder={t('nicknamePlaceholder')}
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-3 text-base font-semibold text-white placeholder-slate-500 outline-none focus:border-sky-400 focus:ring-2 focus:ring-sky-400/20 transition"
          />

          {displayError && (
            <p className="mt-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-300">
              {displayError}
            </p>
          )}

          <div className="mt-4 space-y-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={handleCreate}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-sky-500 py-3 text-sm font-extrabold text-slate-950 shadow-lg shadow-sky-500/20 hover:bg-sky-400 active:scale-[0.99] disabled:opacity-50 transition"
            >
              <Users className="h-4 w-4" />
              {busy ? t('connecting') : t('createRoom')}
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={handleOpenSolo}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 py-2.5 text-sm font-bold text-emerald-300 hover:bg-emerald-500/25 active:scale-[0.99] disabled:opacity-50 transition"
            >
              <Bot className="h-4 w-4" />
              {t('playSoloBots')}
            </button>
          </div>

          <div className="my-4 flex items-center gap-3 text-[11px] font-bold uppercase tracking-wider text-slate-500">
            <span className="h-px flex-1 bg-slate-800" />
            <span>{t('orJoin')}</span>
            <span className="h-px flex-1 bg-slate-800" />
          </div>

          <form onSubmit={handleJoin} className="flex gap-2">
            <input
              type="text"
              value={roomCode}
              onChange={(e) => setRoomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4))}
              placeholder="ABCD"
              aria-label={t('roomCode')}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-center text-base font-black tracking-[0.25em] text-white placeholder-slate-600 uppercase outline-none focus:border-sky-400 focus:ring-2 focus:ring-sky-400/20 transition"
            />
            <button
              type="submit"
              disabled={busy}
              className="flex shrink-0 items-center gap-1.5 rounded-xl bg-slate-100 px-4 py-2.5 text-sm font-extrabold text-slate-950 hover:bg-white active:scale-[0.99] disabled:opacity-50 transition"
            >
              <Play className="h-4 w-4" />
              {t('joinRoom')}
            </button>
          </form>
        </div>
      </div>

      {/* Solo vs Bots Quick Setup Modal */}
      {showSoloModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
          onClick={() => setShowSoloModal(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl border border-slate-700/80 bg-slate-900 p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-300">
                  <Bot className="h-4 w-4" />
                </div>
                <h2 className="text-base font-black text-white">{t('soloSetupTitle')}</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowSoloModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white transition"
                aria-label={t('close')}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4">
              {/* Bot count */}
              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                  {t('botCount')}
                </p>
                <div className="grid grid-cols-7 gap-1.5">
                  {BOT_COUNT_OPTIONS.map((count) => (
                    <button
                      key={count}
                      type="button"
                      onClick={() => setSoloBotCount(count)}
                      className={`rounded-xl py-2 text-sm font-black transition ${
                        soloBotCount === count
                          ? 'bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/25'
                          : 'border border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      {count}
                    </button>
                  ))}
                </div>
              </div>

              {/* Difficulty */}
              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                  {t('botDifficulty')}
                </p>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['casual', 'tactical', 'mixed'] as const).map((diff) => (
                    <button
                      key={diff}
                      type="button"
                      onClick={() => setSoloDifficulty(diff)}
                      className={`rounded-xl py-2 text-xs font-bold transition ${
                        soloDifficulty === diff
                          ? 'bg-sky-500 text-slate-950 shadow-md shadow-sky-500/25'
                          : 'border border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      {diff === 'casual' ? t('casual') : diff === 'tactical' ? t('tactical') : t('mixed')}
                    </button>
                  ))}
                </div>
              </div>

              {/* Target score */}
              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                  {t('targetScore')}
                </p>
                <div className="flex items-center gap-2">
                  {TARGET_PRESETS.map((score) => (
                    <button
                      key={score}
                      type="button"
                      onClick={() => setSoloTargetScore(score)}
                      className={`flex-1 rounded-xl py-2 text-xs font-bold transition ${
                        soloTargetScore === score
                          ? 'bg-amber-400 text-slate-950 shadow-md shadow-amber-400/25'
                          : 'border border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      {score}
                    </button>
                  ))}
                  <input
                    type="number"
                    min={20}
                    max={500}
                    step={10}
                    value={soloTargetScore}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (Number.isFinite(val)) {
                        setSoloTargetScore(Math.max(20, Math.min(500, val)));
                      }
                    }}
                    className="w-20 rounded-xl border border-slate-700 bg-slate-950 px-2 py-2 text-center text-xs font-bold text-white outline-none focus:border-amber-400"
                  />
                </div>
              </div>
            </div>

            <div className="mt-5 flex gap-2">
              <button
                type="button"
                onClick={() => setShowSoloModal(false)}
                className="flex-1 rounded-xl border border-slate-700 bg-slate-800 py-2.5 text-sm font-bold text-slate-300 hover:bg-slate-700 transition"
              >
                {t('cancel')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleConfirmSolo}
                className="flex-1 flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 py-2.5 text-sm font-extrabold text-slate-950 hover:bg-emerald-400 active:scale-[0.99] disabled:opacity-50 transition"
              >
                <Play className="h-4 w-4" />
                {t('startSoloGame')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

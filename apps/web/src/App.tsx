import { useEffect, useRef, useState } from 'react';
import type {
  AckResult,
  BotDifficulty,
  PublicGameState,
  ReactionEmoji,
  ReactionEvent,
  RoomSettings,
} from '@skyjo/shared';
import { GameBoard } from './components/GameBoard';
import { GameOverModal } from './components/GameOverModal';
import { HomeScreen, type SoloGameConfig } from './components/HomeScreen';
import { LobbyScreen } from './components/LobbyScreen';
import { RoundSummaryModal } from './components/RoundSummaryModal';
import { RulesModal } from './components/RulesModal';
import { I18nContext, TRANSLATIONS, type Lang, type TranslationKey } from './i18n';
import {
  getOrCreatePlayerId,
  getRoomCodeFromUrl,
  getSavedNickname,
  getSavedRoomCode,
  getSocket,
  saveNickname,
  saveRoomCode,
  setRoomCodeInUrl,
} from './socket';
import { sound } from './sound';

const LANG_KEY = 'skyjo_lang';

function getInitialLang(): Lang {
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (saved === 'en' || saved === 'es') return saved;
  } catch {
    // ignore
  }
  return 'es';
}

export function App() {
  const [lang, setLangState] = useState<Lang>(getInitialLang);
  const [playerId] = useState<string>(getOrCreatePlayerId);
  const [nickname, setNickname] = useState<string>(getSavedNickname);
  const [gameState, setGameState] = useState<PublicGameState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const [musicEnabled, setMusicEnabled] = useState<boolean>(sound.isMusicEnabled());
  const [sfxEnabled, setSfxEnabled] = useState<boolean>(sound.isSfxEnabled());
  const [reactions, setReactions] = useState<ReactionEvent[]>([]);
  const [clearedBanner, setClearedBanner] = useState<string | null>(null);

  const prevStateRef = useRef<PublicGameState | null>(null);
  const triedReconnectRef = useRef(false);

  const t = (key: TranslationKey): string => TRANSLATIONS[lang][key];

  const setLang = (next: Lang) => {
    setLangState(next);
    try {
      localStorage.setItem(LANG_KEY, next);
    } catch {
      // ignore
    }
  };

  const mapServerError = (code?: string): string => {
    switch (code) {
      case 'ROOM_NOT_FOUND':
        return t('roomNotFound');
      case 'GAME_ALREADY_STARTED':
        return t('gameAlreadyStarted');
      case 'ROOM_FULL':
        return t('roomFull');
      default:
        return code ?? t('roomNotFound');
    }
  };

  useEffect(() => {
    const socket = getSocket();

    const onState = (next: PublicGameState) => {
      const prev = prevStateRef.current;

      // Audio + toast cues on state transitions
      if (prev) {
        let playedPrimaryCue = false;

        if (
          next.lastClearedColumn &&
          next.lastClearedColumn.timestamp !== prev.lastClearedColumn?.timestamp
        ) {
          sound.clearColumn();
          playedPrimaryCue = true;
          const who = next.players.find((p) => p.id === next.lastClearedColumn!.playerId)?.name;
          setClearedBanner(
            who ? `${t('columnCleared')} (${who})` : t('columnCleared')
          );
          setTimeout(() => setClearedBanner(null), 2200);
        }

        if (!prev.isFinalRound && next.isFinalRound) {
          sound.finalRound();
          playedPrimaryCue = true;
        }

        if (prev.phase === 'playing' && next.phase === 'game_over') {
          sound.gameOver(next.winnerIds.includes(playerId));
          playedPrimaryCue = true;
        } else if (prev.phase === 'playing' && next.phase === 'round_end') {
          sound.roundEnd();
          playedPrimaryCue = true;
        } else if (
          next.phase === 'playing' &&
          next.activePlayerId === playerId &&
          prev.activePlayerId !== playerId
        ) {
          sound.turnNotify();
          playedPrimaryCue = true;
        } else if (
          !playedPrimaryCue &&
          next.phase === 'playing' &&
          prev.activePlayerId !== playerId &&
          next.version !== prev.version
        ) {
          sound.botMove();
        }
      }

      prevStateRef.current = next;
      setGameState(next);
      setError(null);
      saveRoomCode(next.roomCode);
      setRoomCodeInUrl(next.roomCode);
    };

    const onReaction = (event: ReactionEvent) => {
      sound.reaction();
      setReactions((prev) => [...prev.slice(-12), event]);
      setTimeout(() => {
        setReactions((prev) => prev.filter((r) => r.timestamp !== event.timestamp));
      }, 2400);
    };

    const onKicked = () => {
      prevStateRef.current = null;
      setGameState(null);
      saveRoomCode(null);
      setRoomCodeInUrl(null);
    };

    const onConnect = () => {
      // Auto-rejoin previous room on reconnect / page reload
      if (triedReconnectRef.current) {
        const activeCode = prevStateRef.current?.roomCode;
        if (activeCode && getSavedNickname()) {
          socket.emit('room:join', {
            roomCode: activeCode,
            playerId,
            name: getSavedNickname(),
          });
        }
        return;
      }
      triedReconnectRef.current = true;
      const urlCode = getRoomCodeFromUrl();
      const savedCode = getSavedRoomCode();
      const savedName = getSavedNickname();
      const targetCode = urlCode ?? savedCode;
      if (targetCode && savedName) {
        socket.emit(
          'room:join',
          { roomCode: targetCode, playerId, name: savedName },
          (res: AckResult<{ roomCode: string }>) => {
            if (!res.ok && !urlCode) {
              saveRoomCode(null);
            }
          }
        );
      }
    };

    socket.on('room:state', onState);
    socket.on('room:reaction', onReaction);
    socket.on('room:kicked', onKicked);
    socket.on('connect', onConnect);

    if (socket.connected) {
      onConnect();
    }

    return () => {
      socket.off('room:state', onState);
      socket.off('room:reaction', onReaction);
      socket.off('room:kicked', onKicked);
      socket.off('connect', onConnect);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playerId]);

  const handleCreateRoom = (name: string) => {
    setBusy(true);
    setError(null);
    setNickname(name);
    saveNickname(name);
    getSocket().emit(
      'room:create',
      { playerId, name },
      (res: AckResult<{ roomCode: string }>) => {
        setBusy(false);
        if (!res.ok) setError(mapServerError(res.error));
      }
    );
  };

  const handlePlaySoloBots = (name: string, config: SoloGameConfig) => {
    setBusy(true);
    setError(null);
    setNickname(name);
    saveNickname(name);

    const initialBots: BotDifficulty[] = Array.from({ length: config.botCount }, (_, idx) => {
      if (config.difficulty === 'casual') return 'casual';
      if (config.difficulty === 'tactical') return 'tactical';
      return idx % 2 === 0 ? 'casual' : 'tactical';
    });

    const socket = getSocket();
    socket.emit(
      'room:create',
      {
        playerId,
        name,
        settings: { targetScore: config.targetScore },
        initialBots,
      },
      (res: AckResult<{ roomCode: string }>) => {
        if (!res.ok || !res.data) {
          setBusy(false);
          setError(mapServerError(res.error));
          return;
        }
        socket.emit(
          'room:startGame',
          { roomCode: res.data.roomCode, playerId },
          () => setBusy(false)
        );
      }
    );
  };

  const handleJoinRoom = (name: string, code: string) => {
    setBusy(true);
    setError(null);
    setNickname(name);
    saveNickname(name);
    getSocket().emit(
      'room:join',
      { roomCode: code, playerId, name },
      (res: AckResult<{ roomCode: string }>) => {
        setBusy(false);
        if (!res.ok) setError(mapServerError(res.error));
      }
    );
  };

  const handleLeave = () => {
    if (gameState) {
      getSocket().emit('room:leave', { roomCode: gameState.roomCode, playerId });
    }
    prevStateRef.current = null;
    setGameState(null);
    saveRoomCode(null);
    setRoomCodeInUrl(null);
  };

  const toggleMusic = () => {
    const next = !musicEnabled;
    setMusicEnabled(next);
    sound.setMusicEnabled(next);
    sound.uiClick();
  };

  const toggleSfx = () => {
    const next = !sfxEnabled;
    setSfxEnabled(next);
    sound.setSfxEnabled(next);
    if (next) sound.uiClick();
  };

  const emitRoom = (event: string, extra?: Record<string, unknown>) => {
    if (!gameState) return;
    getSocket().emit(event, { roomCode: gameState.roomCode, playerId, ...extra });
  };

  const initialUrlCode = getRoomCodeFromUrl() ?? '';

  return (
    <I18nContext.Provider value={{ lang, setLang, t }}>
      {!gameState ? (
        <HomeScreen
          initialName={nickname}
          initialRoomCode={initialUrlCode}
          error={error}
          busy={busy}
          musicEnabled={musicEnabled}
          sfxEnabled={sfxEnabled}
          onToggleMusic={toggleMusic}
          onToggleSfx={toggleSfx}
          onCreateRoom={handleCreateRoom}
          onPlaySoloBots={handlePlaySoloBots}
          onJoinRoom={handleJoinRoom}
          onOpenRules={() => setShowRules(true)}
        />
      ) : gameState.phase === 'lobby' ? (
        <LobbyScreen
          state={gameState}
          playerId={playerId}
          musicEnabled={musicEnabled}
          sfxEnabled={sfxEnabled}
          onToggleMusic={toggleMusic}
          onToggleSfx={toggleSfx}
          onUpdateSettings={(settings: Partial<RoomSettings>) =>
            emitRoom('room:updateSettings', { settings })
          }
          onAddBot={(difficulty: BotDifficulty) =>
            emitRoom('room:addBot', { difficulty })
          }
          onKickPlayer={(targetPlayerId: string) =>
            emitRoom('room:removePlayer', { targetPlayerId })
          }
          onStartGame={() => emitRoom('room:startGame')}
          onLeave={handleLeave}
          onOpenRules={() => setShowRules(true)}
        />
      ) : (
        <>
          <GameBoard
            state={gameState}
            playerId={playerId}
            musicEnabled={musicEnabled}
            sfxEnabled={sfxEnabled}
            reactions={reactions}
            clearedBanner={clearedBanner}
            onToggleMusic={toggleMusic}
            onToggleSfx={toggleSfx}
            onOpenRules={() => setShowRules(true)}
            onLeave={handleLeave}
            onFlipInitial={(slotIndex) => {
              sound.flip();
              emitRoom('game:flipInitial', { slotIndex });
            }}
            onDrawDeck={() => {
              sound.draw();
              emitRoom('game:drawDeck');
            }}
            onDrawDiscard={() => {
              sound.draw();
              emitRoom('game:drawDiscard');
            }}
            onSwapCard={(slotIndex) => {
              sound.swap();
              emitRoom('game:swapCard', { slotIndex });
            }}
            onDiscardDrawn={() => {
              sound.discard();
              emitRoom('game:discardDrawn');
            }}
            onFlipCard={(slotIndex) => {
              sound.flip();
              emitRoom('game:flipCard', { slotIndex });
            }}
            onSendReaction={(emoji: ReactionEmoji) =>
              emitRoom('room:reaction', { emoji })
            }
            onReplaceWithBot={(targetPlayerId) =>
              emitRoom('room:replaceWithBot', { targetPlayerId })
            }
            onKickPlayer={(targetPlayerId) =>
              emitRoom('room:removePlayer', { targetPlayerId })
            }
          />

          {gameState.phase === 'round_end' && (
            <RoundSummaryModal
              state={gameState}
              isHost={gameState.hostId === playerId}
              onNextRound={() => emitRoom('room:nextRound')}
            />
          )}

          {gameState.phase === 'game_over' && (
            <GameOverModal
              state={gameState}
              isHost={gameState.hostId === playerId}
              onPlayAgain={() => emitRoom('room:playAgain')}
              onBackToLobby={() => emitRoom('room:returnToLobby')}
              onLeave={handleLeave}
            />
          )}
        </>
      )}

      <RulesModal open={showRules} onClose={() => setShowRules(false)} />
    </I18nContext.Provider>
  );
}

export default App;

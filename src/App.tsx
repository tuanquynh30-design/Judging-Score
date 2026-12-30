import { useEffect, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { HomeView } from './components/HomeView';
import { RoomView } from './components/RoomView';
import {
  clearStoredPlayer,
  formatRoomCode,
  getActiveRoomCode,
  getStoredPlayer,
  saveStoredPlayer,
  type PlayerSession,
} from './lib/pageant';
import { sb } from './lib/supabase';

function readUrlRoomCode(): string {
  const params = new URLSearchParams(window.location.search);
  return formatRoomCode(params.get('room') || '');
}

export default function App() {
  const [urlRoom] = useState<string>(() => readUrlRoomCode());
  const [me, setMe] = useState<PlayerSession | null>(null);
  const [restoring, setRestoring] = useState<boolean>(() => {
    const candidate = readUrlRoomCode() || getActiveRoomCode() || '';
    return Boolean(candidate.length === 6 && getStoredPlayer(candidate) && sb);
  });

  useEffect(() => {
    let cancelled = false;

    const restoreSession = async () => {
      const targetCode = urlRoom.length === 6 ? urlRoom : getActiveRoomCode();
      if (!targetCode || targetCode.length !== 6 || !sb) {
        if (!cancelled) setRestoring(false);
        return;
      }

      const stored = getStoredPlayer(targetCode);
      if (!stored) {
        if (!cancelled) setRestoring(false);
        return;
      }

      try {
        const [{ data: roomData }, { data: playerData }] = await Promise.all([
          sb.from('rooms').select('code').eq('code', targetCode).maybeSingle(),
          sb
            .from('players')
            .select('id, name')
            .eq('id', stored.id)
            .eq('room_code', targetCode)
            .maybeSingle(),
        ]);

        if (cancelled) return;

        if (roomData && playerData) {
          saveStoredPlayer(targetCode, playerData.id, playerData.name);
          const nextSearch = `?room=${targetCode}`;
          if (window.location.search !== nextSearch) {
            window.history.replaceState(null, '', `${window.location.pathname}${nextSearch}`);
          }
          setMe({ code: targetCode, id: playerData.id, name: playerData.name });
        } else {
          clearStoredPlayer(targetCode);
        }
      } catch {
        // Keep stored session untouched on transient network error; user can retry
      } finally {
        if (!cancelled) setRestoring(false);
      }
    };

    restoreSession();
    return () => {
      cancelled = true;
    };
  }, [urlRoom]);

  const handleEnter = (session: PlayerSession) => {
    saveStoredPlayer(session.code, session.id, session.name);
    window.history.replaceState(null, '', `${window.location.pathname}?room=${session.code}`);
    setMe(session);
  };

  const handleLeave = () => {
    if (me) {
      clearStoredPlayer(me.code);
    }
    window.history.replaceState(null, '', window.location.pathname);
    setMe(null);
  };

  if (restoring) {
    return (
      <main className="flex min-h-dvh items-center justify-center px-5">
        <p className="text-center font-display text-2xl text-gold-soft">
          Đang khôi phục phiên chấm điểm…
        </p>
      </main>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      {me ? (
        <RoomView me={me} leave={handleLeave} />
      ) : (
        <HomeView initialCode={urlRoom} onEnter={handleEnter} />
      )}
    </MotionConfig>
  );
}

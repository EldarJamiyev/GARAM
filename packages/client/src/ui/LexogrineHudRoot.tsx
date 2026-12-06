import { createRoot, type Root } from 'react-dom/client';
import type { CSGO } from 'csgogsi';
// @lexogrine-hud/* resolves via Vite/Vitest alias to third_party/cs2-react-hud/src/*
import api from '@lexogrine-hud/API/index';
import { SettingsProvider } from '@lexogrine-hud/API/contexts/actions';
import Layout from '@lexogrine-hud/HUD/Layout/Layout';
import { GSI } from '@lexogrine-hud/API/HUD/index';
import '@lexogrine-hud/App.css';
import './lexogrine-hud.css';

let offlineApiPatched = false;

function ensureOfflineHudApi(): void {
  if (offlineApiPatched) return;
  offlineApiPatched = true;

  api.players.get = async () => [];
  api.players.getAvatarURLs = async () => ({ custom: '', steam: '' });
  api.camera.get = async () => ({ availablePlayers: [], uuid: 'garam-offline' });
  api.camera.toggleVmix = async () => false;
  api.tournaments.get = async () => ({ tournament: null });
  api.match.get = async () => [];
  api.match.getCurrent = async () => null;
  api.teams.get = async () => [];
  api.teams.getOne = async () => null;
  api.maps.get = async () => [];
}

export interface LexogrineHudHandle {
  container: HTMLElement;
  update: (game: CSGO) => void;
  setVisible: (visible: boolean) => void;
  destroy: () => void;
}

export function mountLexogrineHud(
  parent?: HTMLElement | null,
  initialGame?: CSGO | null
): LexogrineHudHandle {
  ensureOfflineHudApi();

  const existing = document.getElementById('cs2-lexogrine-hud');
  const container = existing ?? document.createElement('div');
  container.id = 'cs2-lexogrine-hud';
  container.style.display = 'block';
  container.style.pointerEvents = 'none';

  if (!container.parentElement) {
    const targetParent = parent ?? document.getElementById('ui-overlay') ?? document.body;
    targetParent.appendChild(container);
  }

  let root: Root | null = createRoot(container);
  let destroyed = false;

  const renderGame = (game: CSGO): void => {
    if (destroyed || !root) return;
    GSI.last = GSI.current;
    GSI.current = game;
    try {
      GSI.emit('data', game);
    } catch {
      // Keep React HUD resilient against partial GSI listener state
    }
    root.render(
      <SettingsProvider>
        <Layout game={game} match={null} />
      </SettingsProvider>
    );
  };

  if (initialGame) {
    renderGame(initialGame);
  }

  return {
    container,
    update: renderGame,
    setVisible(visible: boolean): void {
      if (destroyed) return;
      container.style.display = visible ? 'block' : 'none';
    },
    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      if (root) {
        root.unmount();
        root = null;
      }
      container.remove();
    },
  };
}

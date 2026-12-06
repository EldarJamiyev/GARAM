/// <reference types="vite/client" />
/// <reference types="vite-plugin-svgr/client" />

declare module '*.svg?react' {
  import type { FunctionComponent, SVGProps } from 'react';
  const ReactComponent: FunctionComponent<SVGProps<SVGSVGElement>>;
  export default ReactComponent;
}

declare module '*.scss' {
  const styles: Record<string, string>;
  export default styles;
}

declare module '*.css' {
  const styles: Record<string, string>;
  export default styles;
}

declare module '@lexogrine-hud/API/index' {
  export interface LexogrineApi {
    match: {
      get: () => Promise<unknown[]>;
      getCurrent: () => Promise<unknown>;
    };
    camera: {
      get: () => Promise<{ availablePlayers: Array<{ steamid: string; label: string }>; uuid: string }>;
      toggleVmix: (status?: boolean) => Promise<boolean>;
    };
    teams: {
      getOne: (id: string) => Promise<unknown>;
      get: () => Promise<unknown[]>;
    };
    players: {
      get: (steamids?: string[]) => Promise<unknown[]>;
      getAvatarURLs: (steamid: string) => Promise<{ custom: string; steam: string }>;
    };
    tournaments: {
      get: () => Promise<{ tournament: unknown | null }>;
    };
    maps: {
      get: () => Promise<unknown[]>;
    };
  }
  const api: LexogrineApi;
  export default api;
}

declare module '@lexogrine-hud/API/contexts/actions' {
  import type { ReactNode } from 'react';
  export function SettingsProvider(props: { children: ReactNode }): ReactNode;
}

declare module '@lexogrine-hud/HUD/Layout/Layout' {
  import type { ComponentType } from 'react';
  import type { CSGO } from 'csgogsi';
  export interface LexogrineLayoutProps {
    game: CSGO;
    match: null;
  }
  const Layout: ComponentType<LexogrineLayoutProps>;
  export default Layout;
}

declare module '@lexogrine-hud/API/HUD/index' {
  import type { CSGOGSI } from 'csgogsi';
  export const GSI: CSGOGSI;
}

declare module '@lexogrine-hud/App.css' {
  const styles: Record<string, string>;
  export default styles;
}

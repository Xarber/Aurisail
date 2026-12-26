// SPDX-License-Identifier: AGPL-3.0-only
import { createRoot } from 'react-dom/client';
import { invoke } from '@tauri-apps/api/core';
import { snapshotSchema, type PanelPort } from '../../packages/system/model.ts';
import { ListeningPanel } from '../../packages/system/Panel.tsx';
const port: PanelPort = {
  close: () => invoke('panel_close'),
  async read(known) {
    return snapshotSchema.parse(await invoke('panel_snapshot', { known }));
  },
  send: (epoch, action) => invoke('panel_transport', { epoch, action }),
};
const root = document.getElementById('root');
if (root) createRoot(root).render(<ListeningPanel port={port} />);

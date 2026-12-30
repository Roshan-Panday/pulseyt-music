/**
 * PulseYT Music — Mini-Player Entry
 * Authored by Roshan Panday
 * Copyright (c) 2026 Roshan Panday (MIT License)
 */

import React from 'react';
import ReactDOM from 'react-dom/client';
import { MiniPlayerApp } from './components/MiniPlayerApp';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <MiniPlayerApp />
  </React.StrictMode>
);

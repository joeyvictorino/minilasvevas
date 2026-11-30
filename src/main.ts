// Mini Las Vegas: a living diorama of Las Vegas for the World Affairs Council of Las Vegas.
// Non-commercial and educational. The rendering is adapted from littlecity.io by Derek Yao and
// contributors (MIT); see CREDITS.md for everything this stands on.

import './ui/style.css';
import { start } from './app/app';

const ready = start();
// (The workbench's photographer waits on this.)
(globalThis as { __ready?: Promise<void> }).__ready = ready.catch(() => undefined);
ready.catch((error: unknown) => {
  console.error(error);
  const what = document.getElementById('veil-what');
  if (what) what.textContent = 'Something went wrong while the table was being drawn. Reloading the page may help.';
});

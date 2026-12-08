import { render } from 'preact';
import { App } from './app';
import { startGround } from './ground';
import './style.css';

startGround();
const root = document.getElementById('app');
if (root !== null) render(<App />, root);

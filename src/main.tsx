// Punto de entrada: arranca la conexión con Home Assistant y dibuja la app.
import { MotionConfig } from 'motion/react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { initLayoutSync } from './dashboard/layout';
import { startConnection } from './ha/store';
import './styles.css';
import './editing.css';

startConnection();
initLayoutSync();

// reducedMotion="user": si en tu móvil tienes "Reducir movimiento", las animaciones se suavizan.
createRoot(document.getElementById('root')!).render(
  <MotionConfig reducedMotion="user">
    <App />
  </MotionConfig>,
);

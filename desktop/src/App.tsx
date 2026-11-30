import LyricsOverlay from './components/LyricsOverlay';
import SettingsWindow from './components/SettingsWindow';
import FullscreenPlayer from './components/FullscreenPlayer';

function App() {
  const params = new URLSearchParams(window.location.search);
  const view = params.get('view');

  if (view === 'settings') {
    return <SettingsWindow />;
  }

  if (view === 'fullscreen') {
    return <FullscreenPlayer />;
  }

  return <LyricsOverlay />;
}

export default App;

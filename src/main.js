import './styles/main.css';
import Experience from './experience/Experience.js';
import OverlayUI from './ui/OverlayUI.js';
import LoadingScreen from './ui/LoadingScreen.js';

const canvas = document.querySelector('canvas.webgl');
if (canvas) {
  const experience = new Experience(canvas);
  const loadingScreen = new LoadingScreen(experience);
  experience.loadingScreen = loadingScreen;
  experience.overlayUI = new OverlayUI(experience);
}

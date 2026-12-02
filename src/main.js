import './styles/main.css';
import Experience from './experience/Experience.js';

const canvas = document.querySelector('canvas.webgl');
if (canvas) {
  new Experience(canvas);
}

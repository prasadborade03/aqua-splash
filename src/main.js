import './styles/main.css';
import Experience from './experience/Experience.js';
import QualityControl from './ui/QualityControl.js';

const canvas = document.querySelector('canvas.webgl');
if (canvas) {
  const experience = new Experience(canvas);
  experience.qualityControl = new QualityControl(experience);
}

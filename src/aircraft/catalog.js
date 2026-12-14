import { complex } from './complex.js';
import { jet } from './jet.js';
import { trainer } from './trainer.js';

export const airplanes = [trainer, complex, jet];

export function airplaneById(id) {
  return airplanes.find((aircraft) => aircraft.id === id) ?? trainer;
}

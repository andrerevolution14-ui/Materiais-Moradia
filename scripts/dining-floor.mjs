// Metres in the kitchen's texture space, with the kitchen camera at (0,0).
// The corridor meets the kitchen across the width of the planks. The centre
// of the passage beside the black door jamb is at (-1.10, 3.70) in both views.
// The sideboard and entrance cameras are 2.33 m apart along the corridor
// and 4.24 m apart across it, measured from the skirtings and the stairs.
const sideboard={heading:-.529-Math.PI/2,along:3.34,across:10.05,eye:1.48};
export const diningFloor = {
  sala_jantar:sideboard,
  sala_jantar_posicao2:{
    heading:2.178-Math.PI/2,along:sideboard.along-4.24,across:sideboard.across-2.33,eye:sideboard.eye
  }
};

export function groundCoordinates({heading,along,across,eye},yaw,depression) {
  const d=eye/Math.tan(depression),a=yaw-heading;
  return [along+d*Math.cos(a),across-d*Math.sin(a)];
}

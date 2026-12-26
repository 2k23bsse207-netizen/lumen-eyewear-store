import { FaceShapeItem } from '@/types/eyewear';

interface FaceShapeAvatarProps {
  item: FaceShapeItem;
}

export function FaceShapeAvatar({ item }: FaceShapeAvatarProps) {
  const renderFaceContour = () => {
    switch (item.shapeKind) {
      case 'round':
        return (
          <path
            d="M 64,22 C 88,22 100,40 100,62 C 100,86 85,104 64,104 C 43,104 28,86 28,62 C 28,40 40,22 64,22 Z"
            fill="#FFFFFF"
            stroke="#054A50"
            strokeWidth="1.8"
          />
        );
      case 'heart':
        return (
          <path
            d="M 64,22 C 90,22 100,37 98,56 C 96,74 82,92 64,106 C 46,92 32,74 30,56 C 28,37 38,22 64,22 Z"
            fill="#FFFFFF"
            stroke="#054A50"
            strokeWidth="1.8"
          />
        );
      case 'diamond':
        return (
          <path
            d="M 64,20 C 78,20 86,33 98,56 C 101,62 101,66 98,72 C 86,93 78,106 64,106 C 50,106 42,93 30,72 C 27,66 27,62 30,56 C 42,33 50,20 64,20 Z"
            fill="#FFFFFF"
            stroke="#054A50"
            strokeWidth="1.8"
          />
        );
      case 'oval':
        return (
          <ellipse
            cx="64"
            cy="63"
            rx="32"
            ry="43"
            fill="#FFFFFF"
            stroke="#054A50"
            strokeWidth="1.8"
          />
        );
      case 'square':
      default:
        return (
          <path
            d="M 38,24 L 90,24 C 95,24 98,28 98,34 L 98,82 C 98,94 88,102 74,103 L 54,103 C 40,102 30,94 30,82 L 30,34 C 30,28 33,24 38,24 Z"
            fill="#FFFFFF"
            stroke="#054A50"
            strokeWidth="1.8"
          />
        );
    }
  };

  const renderGlasses = () => {
    switch (item.frameShape) {
      case 'square':
        return (
          <g stroke="#054A50" strokeWidth="2.4" fill="rgba(5, 74, 80, 0.08)">
            <rect x="36" y="49" width="23" height="17" rx="3.5" />
            <rect x="69" y="49" width="23" height="17" rx="3.5" />
            <path d="M 59,55 C 62,53 66,53 69,55" fill="none" />
            <line x1="30" y1="54" x2="36" y2="54" />
            <line x1="92" y1="54" x2="98" y2="54" />
          </g>
        );
      case 'round':
        return (
          <g stroke="#054A50" strokeWidth="2.4" fill="rgba(5, 74, 80, 0.08)">
            <circle cx="48" cy="58" r="11" />
            <circle cx="80" cy="58" r="11" />
            <path d="M 59,56 C 62,53 66,53 69,56" fill="none" />
            <line x1="30" y1="55" x2="37" y2="55" />
            <line x1="91" y1="55" x2="98" y2="55" />
          </g>
        );
      case 'cat-eye':
        return (
          <g stroke="#054A50" strokeWidth="2.4" fill="rgba(5, 74, 80, 0.08)">
            <path d="M 33,49 L 59,52 C 59,62 54,67 46,67 C 38,67 34,60 33,49 Z" />
            <path d="M 95,49 L 69,52 C 69,62 74,67 82,67 C 90,67 94,60 95,49 Z" />
            <path d="M 59,55 C 62,53 66,53 69,55" fill="none" />
          </g>
        );
      case 'aviator':
        return (
          <g stroke="#054A50" strokeWidth="2.2" fill="rgba(5, 74, 80, 0.08)">
            <path d="M 35,51 Q 48,48 59,53 Q 59,68 47,68 Q 36,68 35,51 Z" />
            <path d="M 93,51 Q 80,48 69,53 Q 69,68 81,68 Q 92,68 93,51 Z" />
            <line x1="55" y1="50" x2="73" y2="50" strokeWidth="1.8" />
            <path d="M 59,55 C 62,53 66,53 69,55" fill="none" />
          </g>
        );
      default:
        return (
          <g stroke="#054A50" strokeWidth="2.4" fill="rgba(5, 74, 80, 0.08)">
            <ellipse cx="47.5" cy="57.5" rx="11.5" ry="8.5" />
            <ellipse cx="80.5" cy="57.5" rx="11.5" ry="8.5" />
            <path d="M 59,56 C 62,54 66,54 69,56" fill="none" />
            <line x1="30" y1="55" x2="36" y2="55" />
            <line x1="92" y1="55" x2="98" y2="55" />
          </g>
        );
    }
  };

  return (
    <svg
      viewBox="0 0 128 128"
      className="w-24 h-24 sm:w-28 sm:h-28 mx-auto"
      role="img"
      aria-label={`${item.label} face shape paired with ${item.frameShape} frames`}
    >
      {/* Subtle geometric symmetry guides */}
      <circle cx="64" cy="64" r="56" fill={item.bgColor} opacity="0.65" />
      <line x1="64" y1="12" x2="64" y2="116" stroke="#054A50" strokeOpacity="0.14" strokeDasharray="3 4" />
      <line x1="18" y1="58" x2="110" y2="58" stroke="#054A50" strokeOpacity="0.14" strokeDasharray="3 4" />

      {/* Minimal architectural face outline */}
      {renderFaceContour()}

      {/* Delicate brow / nose / mouth linework */}
      <path d="M 41,44 Q 49,40 57,44" stroke="#054A50" strokeOpacity="0.45" strokeWidth="1.4" strokeLinecap="round" fill="none" />
      <path d="M 71,44 Q 79,40 87,44" stroke="#054A50" strokeOpacity="0.45" strokeWidth="1.4" strokeLinecap="round" fill="none" />
      <path d="M 64,62 L 62,74 Q 64,76 66,74" stroke="#054A50" strokeOpacity="0.35" strokeWidth="1.3" strokeLinecap="round" fill="none" />
      <path d="M 55,85 Q 64,90 73,85" stroke="#054A50" strokeOpacity="0.55" strokeWidth="1.5" strokeLinecap="round" fill="none" />

      {/* Recommended optical silhouette */}
      {renderGlasses()}
    </svg>
  );
}

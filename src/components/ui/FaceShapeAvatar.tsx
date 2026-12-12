import { FaceShapeItem } from '../../types/eyewear';

interface FaceShapeAvatarProps {
  item: FaceShapeItem;
}

export function FaceShapeAvatar({ item }: FaceShapeAvatarProps) {
  const renderBackShape = () => {
    switch (item.shapeKind) {
      case 'round':
        return <circle cx="64" cy="64" r="56" fill={item.bgColor} />;
      case 'heart':
        return (
          <path
            d="M 64,114 C 64,114 14,84 14,46 C 14,26 30,14 47,14 C 57,14 64,22 64,22 C 64,22 71,14 81,14 C 98,14 114,26 114,46 C 114,84 64,114 64,114 Z"
            fill={item.bgColor}
          />
        );
      case 'diamond':
        return (
          <path
            d="M 64,6 L 122,64 L 64,122 L 6,64 Z"
            fill={item.bgColor}
            strokeLinejoin="round"
          />
        );
      case 'oval':
        return <ellipse cx="64" cy="64" rx="46" ry="56" fill={item.bgColor} />;
      case 'square':
      default:
        return <rect x="12" y="12" width="104" height="104" rx="8" fill={item.bgColor} />;
    }
  };

  const renderGlasses = () => {
    switch (item.frameShape) {
      case 'square':
        return (
          <g stroke={item.frameColor} strokeWidth="2.8" fill="rgba(255,255,255,0.22)">
            <rect x="40" y="55" width="20" height="15" rx="3" />
            <rect x="68" y="55" width="20" height="15" rx="3" />
            <line x1="60" y1="60" x2="68" y2="60" />
          </g>
        );
      case 'round':
        return (
          <g stroke={item.frameColor} strokeWidth="2.4" fill="rgba(255,255,255,0.22)">
            <circle cx="50" cy="63" r="9.5" />
            <circle cx="78" cy="63" r="9.5" />
            <path d="M 59.5,62 Q 64,59 68.5,62" fill="none" />
          </g>
        );
      case 'cat-eye':
        return (
          <g stroke={item.frameColor} strokeWidth="2.6" fill="rgba(255,255,255,0.22)">
            <path d="M 38,56 L 59,58 C 60,67 55,71 48,71 C 42,71 39,65 38,56 Z" />
            <path d="M 90,56 L 69,58 C 68,67 73,71 80,71 C 86,71 89,65 90,56 Z" />
            <line x1="59" y1="60" x2="69" y2="60" />
          </g>
        );
      case 'aviator':
        return (
          <g stroke={item.frameColor} strokeWidth="2.2" fill="rgba(255,255,255,0.2)">
            <path d="M 39,57 Q 50,55 60,59 Q 60,72 50,72 Q 40,72 39,57 Z" />
            <path d="M 89,57 Q 78,55 68,59 Q 68,72 78,72 Q 88,72 89,57 Z" />
            <line x1="56" y1="56" x2="72" y2="56" />
          </g>
        );
      default:
        return (
          <g stroke={item.frameColor} strokeWidth="2.5" fill="rgba(255,255,255,0.22)">
            <ellipse cx="50" cy="63" rx="10" ry="7.5" />
            <ellipse cx="78" cy="63" rx="10" ry="7.5" />
            <line x1="60" y1="62" x2="68" y2="62" />
          </g>
        );
    }
  };

  return (
    <svg
      viewBox="0 0 128 128"
      className="w-28 h-28 sm:w-32 sm:h-32 mx-auto"
      role="img"
      aria-label={`${item.label} face shape guide`}
    >
      {renderBackShape()}
      {/* Shoulders */}
      <path
        d="M 34,116 C 36,96 48,90 64,90 C 80,90 92,96 94,116"
        fill="#1E293B"
      />
      {/* Neck */}
      <rect x="56" y="79" width="16" height="16" rx="6" fill={item.skinTone} />
      {/* Hair Back */}
      {(item.hairStyle === 'waves' || item.hairStyle === 'long') && (
        <path
          d="M 36,56 C 34,34 48,24 64,24 C 80,24 94,34 92,56 L 94,94 L 34,94 Z"
          fill={item.hairColor}
        />
      )}
      {item.hairStyle === 'bob' && (
        <path
          d="M 37,54 C 36,32 48,24 64,24 C 80,24 92,32 91,54 L 89,82 L 39,82 Z"
          fill={item.hairColor}
        />
      )}
      {/* Face */}
      <path
        d="M 42,56 C 42,38 52,30 64,30 C 76,30 86,38 86,56 C 86,74 76,86 64,86 C 52,86 42,74 42,56 Z"
        fill={item.skinTone}
      />
      {/* Top Hair */}
      {item.hairStyle === 'short' || item.hairStyle === 'curly' ? (
        <path
          d="M 41,52 C 40,31 51,22 64,22 C 77,22 88,31 87,52 C 83,42 75,38 64,38 C 53,38 45,42 41,52 Z"
          fill={item.hairColor}
        />
      ) : (
        <path
          d="M 41,52 C 42,31 53,24 64,24 C 75,24 86,31 87,52 C 80,38 71,36 64,41 C 57,36 48,38 41,52 Z"
          fill={item.hairColor}
        />
      )}
      {/* Facial Features */}
      <circle cx="51" cy="63" r="1.8" fill="#1F2937" />
      <circle cx="77" cy="63" r="1.8" fill="#1F2937" />
      <path d="M 56,74 Q 64,80 72,74" stroke="#9F5347" strokeWidth="2.2" strokeLinecap="round" fill="none" />
      {/* Eyewear */}
      {renderGlasses()}
    </svg>
  );
}

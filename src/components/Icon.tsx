// Dibuja un icono de Material Design Icons a partir de su "path".
interface Props {
  path: string;
  size?: number;
}

export function Icon({ path, size = 24 }: Props) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" style={{ display: 'block' }}>
      <path d={path} fill="currentColor" />
    </svg>
  );
}

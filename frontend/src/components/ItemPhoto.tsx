import { usePhoto } from '../lib/photos';
import { BoxesIcon } from './icons';

interface Props {
  url: string | null | undefined; // the item's photoUrl
  name: string; // for the picture's alt text
  size?: number; // a small square (lines in a table); leave out to fill the parent
}

/** An item's photo, or the box icon while there's none (or it's still loading). */
export function ItemPhoto({ url, name, size }: Props) {
  const src = usePhoto(url);
  if (size) {
    return (
      <span className="item-thumb" style={{ width: size, height: size }}>
        {src ? <img src={src} alt={name} /> : <BoxesIcon />}
      </span>
    );
  }
  return src ? <img src={src} alt={name} /> : <BoxesIcon />;
}

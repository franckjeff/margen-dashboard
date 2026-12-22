import { useEffect, useState } from "react";
import { Link } from "react-router";
import { fullName } from "../../lib/format";
import { pictureLink } from "../../lib/pictures";

type Named = { first_name: string; last_name: string };

// undefined while the link is on its way, null when there's no photo or it can't be shown.
export function usePhotoLink(id: string | null | undefined) {
  const [found, setFound] = useState<{ id: string; link: string | null } | null>(null);
  useEffect(() => {
    if (!id) return;
    let live = true;
    void pictureLink(id).then((link) => live && setFound({ id, link }));
    return () => {
      live = false;
    };
  }, [id]);
  if (!id) return null;
  return found?.id === id ? found.link : undefined;
}

export const initials = (a: Named) => `${a.first_name.trim().charAt(0)}${a.last_name.trim().charAt(0)}`.toUpperCase();

// The photo, or the athlete's initials in the same square. The name is always written beside it, so it's left out
// for screen readers unless alt is given.
export function PhotoSquare({ athlete, link, alt = "" }: { athlete: Named; link: string | null | undefined; alt?: string }) {
  if (link === undefined) return <span className="photo-square loading" aria-hidden="true" />;
  if (link === null) {
    return (
      <span className="photo-square" aria-hidden="true">
        {initials(athlete)}
      </span>
    );
  }
  return <img className="photo-square" src={link} alt={alt} loading="lazy" />;
}

// A small photo in front of an athlete's name in lists. to: the athlete's page, for those who can open it. The name
// beside it is the same link, so the keyboard skips this one.
export function AthleteThumb({ athlete, photoId, to }: { athlete: Named; photoId?: string | null; to?: string }) {
  const square = <PhotoSquare athlete={athlete} link={usePhotoLink(photoId)} />;
  return to ? (
    <Link to={to} className="athlete-thumb" tabIndex={-1} aria-hidden="true" title={fullName(athlete)}>
      {square}
    </Link>
  ) : (
    <span className="athlete-thumb">{square}</span>
  );
}

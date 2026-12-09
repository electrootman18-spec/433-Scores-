import React from 'react';
import { TeamFlagId } from '../types/poster';

function starPoints(cx: number, cy: number, outerR: number, innerR: number, points = 5): string {
  const pts: string[] = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (Math.PI / points) * i - Math.PI / 2;
    pts.push(`${(cx + r * Math.cos(angle)).toFixed(2)},${(cy + r * Math.sin(angle)).toFixed(2)}`);
  }
  return pts.join(' ');
}

function drawStarPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number
) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    const px = cx + r * Math.cos(angle);
    const py = cy + r * Math.sin(angle);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

export function isCircularFlagUrl(url?: string): boolean {
  if (!url) return false;
  return url.includes('circle-flags') || url.includes('circle_flags');
}

export const TeamFlagSvg: React.FC<{
  flag: TeamFlagId;
  customUrl?: string;
  className?: string;
}> = ({ flag, customUrl, className = 'w-12 h-12' }) => {
  if (customUrl) {
    const isCircular = isCircularFlagUrl(customUrl);
    return (
      <img
        src={customUrl}
        alt=""
        referrerPolicy="no-referrer"
        className={
          isCircular
            ? `${className} rounded-full object-cover`
            : `${className} object-contain`
        }
      />
    );
  }

  const renderBadgeInner = () => {
    switch (flag) {
      case 'neutral':
        return (
          <>
            <rect x="0" y="0" width="100" height="100" fill="#1E293B" />
            <path
              d="M50 16 L78 27 V51 C78 68 65 80 50 86 C35 80 22 68 22 51 V27 Z"
              fill="#334155"
              stroke="#94A3B8"
              strokeWidth="4"
            />
            <circle cx="50" cy="49" r="11" fill="none" stroke="#CBD5E1" strokeWidth="3.5" />
          </>
        );
      // --- National Flags ---
      case 'algeria':
        return (
          <>
            <rect x="0" y="0" width="50" height="100" fill="#006233" />
            <rect x="50" y="0" width="50" height="100" fill="#FFFFFF" />
            <circle cx="50" cy="50" r="23" fill="#D21034" />
            <circle cx="55.5" cy="50" r="18.2" fill="#FFFFFF" />
            <polygon points={starPoints(59, 50, 9.5, 3.8)} fill="#D21034" />
          </>
        );
      case 'togo':
        return (
          <>
            <rect x="0" y="0" width="100" height="20" fill="#006A4E" />
            <rect x="0" y="20" width="100" height="20" fill="#FFCE00" />
            <rect x="0" y="40" width="100" height="20" fill="#006A4E" />
            <rect x="0" y="60" width="100" height="20" fill="#FFCE00" />
            <rect x="0" y="80" width="100" height="20" fill="#006A4E" />
            <rect x="0" y="0" width="52" height="60" fill="#D21034" />
            <polygon points={starPoints(26, 30, 14, 5.5)} fill="#FFFFFF" />
          </>
        );
      case 'morocco':
        return (
          <>
            <rect x="0" y="0" width="100" height="100" fill="#C1272D" />
            <polygon
              points={starPoints(50, 50, 22, 8.5)}
              fill="none"
              stroke="#006233"
              strokeWidth="4.5"
              strokeLinejoin="miter"
            />
          </>
        );
      case 'niger':
        return (
          <>
            <rect x="0" y="0" width="100" height="33.34" fill="#E05206" />
            <rect x="0" y="33.33" width="100" height="33.34" fill="#FFFFFF" />
            <rect x="0" y="66.66" width="100" height="33.34" fill="#0DB02B" />
            <circle cx="50" cy="50" r="13.5" fill="#E05206" />
          </>
        );
      case 'egypt':
        return (
          <>
            <rect x="0" y="0" width="100" height="33.34" fill="#CE1126" />
            <rect x="0" y="33.33" width="100" height="33.34" fill="#FFFFFF" />
            <rect x="0" y="66.66" width="100" height="33.34" fill="#111111" />
            <polygon points="44,41 56,41 53,58 47,58" fill="#C09300" />
            <circle cx="50" cy="45" r="4" fill="#C09300" />
          </>
        );
      case 'tunisia':
        return (
          <>
            <rect x="0" y="0" width="100" height="100" fill="#E70013" />
            <circle cx="50" cy="50" r="24" fill="#FFFFFF" />
            <circle cx="50" cy="50" r="17" fill="#E70013" />
            <circle cx="54" cy="50" r="13.5" fill="#FFFFFF" />
            <polygon points={starPoints(57, 50, 8, 3.2)} fill="#E70013" />
          </>
        );
      case 'senegal':
        return (
          <>
            <rect x="0" y="0" width="33.34" height="100" fill="#00853F" />
            <rect x="33.33" y="0" width="33.34" height="100" fill="#FDEF42" />
            <rect x="66.66" y="0" width="33.34" height="100" fill="#E31B23" />
            <polygon points={starPoints(50, 50, 13, 5)} fill="#00853F" />
          </>
        );
      case 'nigeria':
        return (
          <>
            <rect x="0" y="0" width="33.34" height="100" fill="#008751" />
            <rect x="33.33" y="0" width="33.34" height="100" fill="#FFFFFF" />
            <rect x="66.66" y="0" width="33.34" height="100" fill="#008751" />
          </>
        );
      case 'ivory-coast':
        return (
          <>
            <rect x="0" y="0" width="33.34" height="100" fill="#F77F00" />
            <rect x="33.33" y="0" width="33.34" height="100" fill="#FFFFFF" />
            <rect x="66.66" y="0" width="33.34" height="100" fill="#009E60" />
          </>
        );
      case 'cameroon':
        return (
          <>
            <rect x="0" y="0" width="33.34" height="100" fill="#007A5E" />
            <rect x="33.33" y="0" width="33.34" height="100" fill="#CE1126" />
            <rect x="66.66" y="0" width="33.34" height="100" fill="#FCD116" />
            <polygon points={starPoints(50, 50, 12, 4.8)} fill="#FCD116" />
          </>
        );
      case 'france':
        return (
          <>
            <rect x="0" y="0" width="33.34" height="100" fill="#002395" />
            <rect x="33.33" y="0" width="33.34" height="100" fill="#FFFFFF" />
            <rect x="66.66" y="0" width="33.34" height="100" fill="#ED2939" />
          </>
        );
      case 'spain':
        return (
          <>
            <rect x="0" y="0" width="100" height="25" fill="#AA151B" />
            <rect x="0" y="25" width="100" height="50" fill="#F1BF00" />
            <rect x="0" y="75" width="100" height="25" fill="#AA151B" />
          </>
        );

      // --- Serie A Club Crests ---
      case 'juventus':
        return (
          <>
            <rect x="0" y="0" width="100" height="100" fill="#111111" />
            <rect x="18" y="0" width="16" height="100" fill="#FFFFFF" />
            <rect x="50" y="0" width="16" height="100" fill="#FFFFFF" />
            <rect x="82" y="0" width="18" height="100" fill="#FFFFFF" />
            <circle cx="50" cy="50" r="32" fill="#111111" stroke="#FFFFFF" strokeWidth="4" />
            <text
              x="50"
              y="62"
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="40"
              fontWeight="900"
              fontFamily="Barlow Condensed, sans-serif"
            >
              J
            </text>
          </>
        );
      case 'napoli':
        return (
          <>
            <rect x="0" y="0" width="100" height="100" fill="#003C82" />
            <circle cx="50" cy="50" r="38" fill="#008FD7" stroke="#FFFFFF" strokeWidth="3.5" />
            <text
              x="50"
              y="64"
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="44"
              fontWeight="900"
              fontFamily="Barlow Condensed, sans-serif"
            >
              N
            </text>
          </>
        );
      case 'milan':
        return (
          <>
            <rect x="0" y="0" width="100" height="100" fill="#111111" />
            <rect x="0" y="0" width="20" height="100" fill="#FB090B" />
            <rect x="40" y="0" width="20" height="100" fill="#FB090B" />
            <rect x="80" y="0" width="20" height="100" fill="#FB090B" />
            <rect x="0" y="34" width="100" height="32" fill="#FFFFFF" />
            <text
              x="50"
              y="58"
              textAnchor="middle"
              fill="#111111"
              fontSize="24"
              fontWeight="900"
              fontFamily="Barlow Condensed, sans-serif"
            >
              ACM
            </text>
          </>
        );
      case 'inter':
        return (
          <>
            <rect x="0" y="0" width="100" height="100" fill="#010E80" />
            <circle cx="50" cy="50" r="42" fill="#111111" stroke="#C6A664" strokeWidth="4" />
            <circle cx="50" cy="50" r="32" fill="#0068A8" />
            <text
              x="50"
              y="61"
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="32"
              fontWeight="900"
              fontFamily="Barlow Condensed, sans-serif"
            >
              IM
            </text>
          </>
        );
      case 'roma':
        return (
          <>
            <rect x="0" y="0" width="100" height="52" fill="#8E1F2F" />
            <rect x="0" y="52" width="100" height="48" fill="#F0BC42" />
            <circle cx="50" cy="50" r="34" fill="#8E1F2F" stroke="#F0BC42" strokeWidth="4" />
            <text
              x="50"
              y="59"
              textAnchor="middle"
              fill="#F0BC42"
              fontSize="26"
              fontWeight="900"
              fontFamily="Barlow Condensed, sans-serif"
            >
              ASR
            </text>
          </>
        );
      case 'lazio':
        return (
          <>
            <rect x="0" y="0" width="100" height="100" fill="#87D8F7" />
            <rect x="0" y="0" width="100" height="32" fill="#FFFFFF" />
            <polygon points="15,44 50,30 85,44 65,50 50,42 35,50" fill="#D4AF37" />
            <text
              x="50"
              y="76"
              textAnchor="middle"
              fill="#04264C"
              fontSize="23"
              fontWeight="900"
              fontFamily="Barlow Condensed, sans-serif"
            >
              LAZIO
            </text>
          </>
        );
      case 'atalanta':
        return (
          <>
            <rect x="0" y="0" width="50" height="100" fill="#111111" />
            <rect x="50" y="0" width="50" height="100" fill="#1E71B8" />
            <circle cx="50" cy="50" r="34" fill="#0B1F3A" stroke="#FFFFFF" strokeWidth="3.5" />
            <text
              x="50"
              y="60"
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="27"
              fontWeight="900"
              fontFamily="Barlow Condensed, sans-serif"
            >
              ATA
            </text>
          </>
        );
      case 'fiorentina':
        return (
          <>
            <rect x="0" y="0" width="100" height="100" fill="#4B2882" />
            <polygon points="50,10 90,50 50,90 10,50" fill="#FFFFFF" />
            <polygon points="50,18 82,50 50,82 18,50" fill="#592C82" />
            <polygon points="50,26 62,52 50,74 38,52" fill="#D21034" />
          </>
        );
      case 'torino':
        return (
          <>
            <rect x="0" y="0" width="100" height="100" fill="#8A1E03" />
            <circle cx="50" cy="50" r="36" fill="none" stroke="#F0BC42" strokeWidth="4" />
            <text
              x="50"
              y="61"
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="28"
              fontWeight="900"
              fontFamily="Barlow Condensed, sans-serif"
            >
              TOR
            </text>
          </>
        );
      case 'bologna':
        return (
          <>
            <rect x="0" y="0" width="25" height="100" fill="#A21C26" />
            <rect x="25" y="0" width="25" height="100" fill="#1A2F48" />
            <rect x="50" y="0" width="25" height="100" fill="#A21C26" />
            <rect x="75" y="0" width="25" height="100" fill="#1A2F48" />
            <rect x="0" y="37" width="100" height="26" fill="#FFFFFF" />
            <text
              x="50"
              y="58"
              textAnchor="middle"
              fill="#1A2F48"
              fontSize="22"
              fontWeight="900"
              fontFamily="Barlow Condensed, sans-serif"
            >
              BFC
            </text>
          </>
        );
      case 'udinese':
        return (
          <>
            <rect x="0" y="0" width="50" height="100" fill="#111111" />
            <rect x="50" y="0" width="50" height="100" fill="#FFFFFF" />
            <circle cx="50" cy="50" r="33" fill="#111111" stroke="#D4AF37" strokeWidth="4" />
            <text
              x="50"
              y="60"
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="26"
              fontWeight="900"
              fontFamily="Barlow Condensed, sans-serif"
            >
              UDI
            </text>
          </>
        );
      case 'sassuolo':
        return (
          <>
            <rect x="0" y="0" width="25" height="100" fill="#00A752" />
            <rect x="25" y="0" width="25" height="100" fill="#111111" />
            <rect x="50" y="0" width="25" height="100" fill="#00A752" />
            <rect x="75" y="0" width="25" height="100" fill="#111111" />
            <circle cx="50" cy="50" r="28" fill="#111111" stroke="#00A752" strokeWidth="3.5" />
            <text
              x="50"
              y="59"
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="24"
              fontWeight="900"
              fontFamily="Barlow Condensed, sans-serif"
            >
              SAS
            </text>
          </>
        );
      case 'sampdoria':
        return (
          <>
            <rect x="0" y="0" width="100" height="100" fill="#005DAA" />
            <rect x="0" y="34" width="100" height="32" fill="#FFFFFF" />
            <rect x="0" y="40" width="100" height="8" fill="#D21034" />
            <rect x="0" y="52" width="100" height="8" fill="#111111" />
          </>
        );
      case 'verona':
        return (
          <>
            <rect x="0" y="0" width="50" height="100" fill="#00205B" />
            <rect x="50" y="0" width="50" height="100" fill="#FFCD00" />
            <circle cx="50" cy="50" r="32" fill="#00205B" stroke="#FFCD00" strokeWidth="4" />
            <text
              x="50"
              y="60"
              textAnchor="middle"
              fill="#FFCD00"
              fontSize="29"
              fontWeight="900"
              fontFamily="Barlow Condensed, sans-serif"
            >
              HV
            </text>
          </>
        );
      case 'monza':
        return (
          <>
            <rect x="0" y="0" width="100" height="100" fill="#CE1126" />
            <rect x="41" y="0" width="18" height="100" fill="#FFFFFF" />
            <circle cx="50" cy="50" r="26" fill="#CE1126" stroke="#FFFFFF" strokeWidth="3.5" />
            <text
              x="50"
              y="59"
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="28"
              fontWeight="900"
              fontFamily="Barlow Condensed, sans-serif"
            >
              M
            </text>
          </>
        );
      case 'empoli':
        return (
          <>
            <rect x="0" y="0" width="100" height="100" fill="#0057A8" />
            <rect x="0" y="36" width="100" height="28" fill="#FFFFFF" />
            <text
              x="50"
              y="58"
              textAnchor="middle"
              fill="#0057A8"
              fontSize="24"
              fontWeight="900"
              fontFamily="Barlow Condensed, sans-serif"
            >
              EFC
            </text>
          </>
        );
      case 'spezia':
        return (
          <>
            <rect x="0" y="0" width="100" height="100" fill="#FFFFFF" />
            <circle cx="50" cy="50" r="40" fill="#111111" stroke="#D4AF37" strokeWidth="3.5" />
            <text
              x="50"
              y="60"
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="30"
              fontWeight="900"
              fontFamily="Barlow Condensed, sans-serif"
            >
              SC
            </text>
          </>
        );
      case 'lecce':
        return (
          <>
            <rect x="0" y="0" width="20" height="100" fill="#FFCE00" />
            <rect x="20" y="0" width="20" height="100" fill="#D21034" />
            <rect x="40" y="0" width="20" height="100" fill="#FFCE00" />
            <rect x="60" y="0" width="20" height="100" fill="#D21034" />
            <rect x="80" y="0" width="20" height="100" fill="#FFCE00" />
            <circle cx="50" cy="50" r="26" fill="#0A2342" stroke="#FFCE00" strokeWidth="3" />
            <text
              x="50"
              y="59"
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="23"
              fontWeight="900"
              fontFamily="Barlow Condensed, sans-serif"
            >
              USL
            </text>
          </>
        );
      case 'cremonese':
        return (
          <>
            <rect x="0" y="0" width="25" height="100" fill="#9CA3AF" />
            <rect x="25" y="0" width="25" height="100" fill="#D21034" />
            <rect x="50" y="0" width="25" height="100" fill="#9CA3AF" />
            <rect x="75" y="0" width="25" height="100" fill="#D21034" />
            <circle cx="50" cy="50" r="27" fill="#FFFFFF" stroke="#D21034" strokeWidth="3" />
            <text
              x="50"
              y="59"
              textAnchor="middle"
              fill="#D21034"
              fontSize="23"
              fontWeight="900"
              fontFamily="Barlow Condensed, sans-serif"
            >
              USC
            </text>
          </>
        );
      case 'salernitana':
        return (
          <>
            <rect x="0" y="0" width="100" height="100" fill="#7A1B2E" />
            <circle cx="50" cy="50" r="36" fill="none" stroke="#D4AF37" strokeWidth="4" />
            <text
              x="50"
              y="60"
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="26"
              fontWeight="900"
              fontFamily="Barlow Condensed, sans-serif"
            >
              SAL
            </text>
          </>
        );
    }
  };

  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
      {renderBadgeInner()}
    </svg>
  );
};

export function drawFlagOnCanvas(
  ctx: CanvasRenderingContext2D,
  flag: TeamFlagId,
  cx: number,
  cy: number,
  radius: number,
  customImg?: HTMLImageElement | null
) {
  const x0 = cx - radius;
  const y0 = cy - radius;
  const size = radius * 2;
  const u = size / 100;

  if (customImg) {
    if (isCircularFlagUrl(customImg.src)) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(customImg, x0, y0, size, size);
      ctx.restore();
      return;
    }
    // Transparent PNG crest: draw directly without white fill or circular clipping
    ctx.save();
    const scaleFit = Math.min(size / customImg.width, size / customImg.height);
    const dw = customImg.width * scaleFit;
    const dh = customImg.height * scaleFit;
    ctx.drawImage(customImg, cx - dw / 2, cy - dh / 2, dw, dh);
    ctx.restore();
    return;
  }

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();

  const rect = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(x0 + x * u, y0 + y * u, w * u, h * u);
  };

  const circle = (x: number, y: number, r: number, fill?: string, stroke?: string, lw = 3) => {
    ctx.beginPath();
    ctx.arc(x0 + x * u, y0 + y * u, r * u, 0, Math.PI * 2);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw * u;
      ctx.stroke();
    }
  };

  const label = (txt: string, x: number, y: number, fontSize: number, color: string) => {
    ctx.fillStyle = color;
    ctx.font = `900 ${fontSize * u}px "Barlow Condensed", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(txt, x0 + x * u, y0 + y * u);
  };

  switch (flag) {
    case 'neutral': {
      rect(0, 0, 100, 100, '#1E293B');
      ctx.beginPath();
      ctx.moveTo(x0 + 50 * u, y0 + 16 * u);
      ctx.lineTo(x0 + 78 * u, y0 + 27 * u);
      ctx.lineTo(x0 + 78 * u, y0 + 51 * u);
      ctx.quadraticCurveTo(x0 + 78 * u, y0 + 74 * u, x0 + 50 * u, y0 + 86 * u);
      ctx.quadraticCurveTo(x0 + 22 * u, y0 + 74 * u, x0 + 22 * u, y0 + 51 * u);
      ctx.lineTo(x0 + 22 * u, y0 + 27 * u);
      ctx.closePath();
      ctx.fillStyle = '#334155';
      ctx.fill();
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 4 * u;
      ctx.stroke();
      circle(50, 49, 11, undefined, '#CBD5E1', 3.5);
      break;
    }
    case 'algeria': {
      rect(0, 0, 50, 100, '#006233');
      rect(50, 0, 50, 100, '#FFFFFF');
      circle(50, 50, 23, '#D21034');
      circle(55.5, 50, 18.2, '#FFFFFF');
      ctx.fillStyle = '#D21034';
      drawStarPath(ctx, x0 + 59 * u, y0 + 50 * u, 9.5 * u, 3.8 * u);
      ctx.fill();
      break;
    }
    case 'togo': {
      rect(0, 0, 100, 20, '#006A4E');
      rect(0, 20, 100, 20, '#FFCE00');
      rect(0, 40, 100, 20, '#006A4E');
      rect(0, 60, 100, 20, '#FFCE00');
      rect(0, 80, 100, 20, '#006A4E');
      rect(0, 0, 52, 60, '#D21034');
      ctx.fillStyle = '#FFFFFF';
      drawStarPath(ctx, x0 + 26 * u, y0 + 30 * u, 14 * u, 5.5 * u);
      ctx.fill();
      break;
    }
    case 'morocco': {
      rect(0, 0, 100, 100, '#C1272D');
      ctx.strokeStyle = '#006233';
      ctx.lineWidth = 4.5 * u;
      drawStarPath(ctx, x0 + 50 * u, y0 + 50 * u, 22 * u, 8.5 * u);
      ctx.stroke();
      break;
    }
    case 'niger': {
      rect(0, 0, 100, 33.4, '#E05206');
      rect(0, 33.3, 100, 33.4, '#FFFFFF');
      rect(0, 66.6, 100, 33.4, '#0DB02B');
      circle(50, 50, 13.5, '#E05206');
      break;
    }
    case 'egypt': {
      rect(0, 0, 100, 33.4, '#CE1126');
      rect(0, 33.3, 100, 33.4, '#FFFFFF');
      rect(0, 66.6, 100, 33.4, '#111111');
      rect(46, 42, 8, 16, '#C09300');
      break;
    }
    case 'tunisia': {
      rect(0, 0, 100, 100, '#E70013');
      circle(50, 50, 24, '#FFFFFF');
      circle(50, 50, 17, '#E70013');
      circle(54, 50, 13.5, '#FFFFFF');
      ctx.fillStyle = '#E70013';
      drawStarPath(ctx, x0 + 57 * u, y0 + 50 * u, 8 * u, 3.2 * u);
      ctx.fill();
      break;
    }
    case 'senegal': {
      rect(0, 0, 33.4, 100, '#00853F');
      rect(33.3, 0, 33.4, 100, '#FDEF42');
      rect(66.6, 0, 33.4, 100, '#E31B23');
      ctx.fillStyle = '#00853F';
      drawStarPath(ctx, x0 + 50 * u, y0 + 50 * u, 13 * u, 5 * u);
      ctx.fill();
      break;
    }
    case 'nigeria': {
      rect(0, 0, 33.4, 100, '#008751');
      rect(33.3, 0, 33.4, 100, '#FFFFFF');
      rect(66.6, 0, 33.4, 100, '#008751');
      break;
    }
    case 'ivory-coast': {
      rect(0, 0, 33.4, 100, '#F77F00');
      rect(33.3, 0, 33.4, 100, '#FFFFFF');
      rect(66.6, 0, 33.4, 100, '#009E60');
      break;
    }
    case 'cameroon': {
      rect(0, 0, 33.4, 100, '#007A5E');
      rect(33.3, 0, 33.4, 100, '#CE1126');
      rect(66.6, 0, 33.4, 100, '#FCD116');
      ctx.fillStyle = '#FCD116';
      drawStarPath(ctx, x0 + 50 * u, y0 + 50 * u, 12 * u, 4.8 * u);
      ctx.fill();
      break;
    }
    case 'france': {
      rect(0, 0, 33.4, 100, '#002395');
      rect(33.3, 0, 33.4, 100, '#FFFFFF');
      rect(66.6, 0, 33.4, 100, '#ED2939');
      break;
    }
    case 'spain': {
      rect(0, 0, 100, 25, '#AA151B');
      rect(0, 25, 100, 50, '#F1BF00');
      rect(0, 75, 100, 25, '#AA151B');
      break;
    }
    // Serie A Clubs
    case 'juventus': {
      rect(0, 0, 100, 100, '#111111');
      rect(18, 0, 16, 100, '#FFFFFF');
      rect(50, 0, 16, 100, '#FFFFFF');
      rect(82, 0, 18, 100, '#FFFFFF');
      circle(50, 50, 32, '#111111', '#FFFFFF', 4);
      label('J', 50, 52, 40, '#FFFFFF');
      break;
    }
    case 'napoli': {
      rect(0, 0, 100, 100, '#003C82');
      circle(50, 50, 38, '#008FD7', '#FFFFFF', 3.5);
      label('N', 50, 52, 44, '#FFFFFF');
      break;
    }
    case 'milan': {
      rect(0, 0, 100, 100, '#111111');
      rect(0, 0, 20, 100, '#FB090B');
      rect(40, 0, 20, 100, '#FB090B');
      rect(80, 0, 20, 100, '#FB090B');
      rect(0, 34, 100, 32, '#FFFFFF');
      label('ACM', 50, 51, 24, '#111111');
      break;
    }
    case 'inter': {
      rect(0, 0, 100, 100, '#010E80');
      circle(50, 50, 42, '#111111', '#C6A664', 4);
      circle(50, 50, 32, '#0068A8');
      label('IM', 50, 51, 32, '#FFFFFF');
      break;
    }
    case 'roma': {
      rect(0, 0, 100, 52, '#8E1F2F');
      rect(0, 52, 100, 48, '#F0BC42');
      circle(50, 50, 34, '#8E1F2F', '#F0BC42', 4);
      label('ASR', 50, 51, 26, '#F0BC42');
      break;
    }
    case 'lazio': {
      rect(0, 0, 100, 100, '#87D8F7');
      rect(0, 0, 100, 32, '#FFFFFF');
      ctx.fillStyle = '#D4AF37';
      ctx.beginPath();
      ctx.moveTo(x0 + 15 * u, y0 + 44 * u);
      ctx.lineTo(x0 + 50 * u, y0 + 30 * u);
      ctx.lineTo(x0 + 85 * u, y0 + 44 * u);
      ctx.lineTo(x0 + 65 * u, y0 + 50 * u);
      ctx.lineTo(x0 + 50 * u, y0 + 42 * u);
      ctx.lineTo(x0 + 35 * u, y0 + 50 * u);
      ctx.closePath();
      ctx.fill();
      label('LAZIO', 50, 68, 23, '#04264C');
      break;
    }
    case 'atalanta': {
      rect(0, 0, 50, 100, '#111111');
      rect(50, 0, 50, 100, '#1E71B8');
      circle(50, 50, 34, '#0B1F3A', '#FFFFFF', 3.5);
      label('ATA', 50, 51, 27, '#FFFFFF');
      break;
    }
    case 'fiorentina': {
      rect(0, 0, 100, 100, '#4B2882');
      const poly = (pts: number[][], fill: string) => {
        ctx.fillStyle = fill;
        ctx.beginPath();
        pts.forEach(([px, py], i) => {
          if (i === 0) ctx.moveTo(x0 + px * u, y0 + py * u);
          else ctx.lineTo(x0 + px * u, y0 + py * u);
        });
        ctx.closePath();
        ctx.fill();
      };
      poly([[50, 10], [90, 50], [50, 90], [10, 50]], '#FFFFFF');
      poly([[50, 18], [82, 50], [50, 82], [18, 50]], '#592C82');
      poly([[50, 26], [62, 52], [50, 74], [38, 52]], '#D21034');
      break;
    }
    case 'torino': {
      rect(0, 0, 100, 100, '#8A1E03');
      circle(50, 50, 36, undefined, '#F0BC42', 4);
      label('TOR', 50, 51, 28, '#FFFFFF');
      break;
    }
    case 'bologna': {
      rect(0, 0, 25, 100, '#A21C26');
      rect(25, 0, 25, 100, '#1A2F48');
      rect(50, 0, 25, 100, '#A21C26');
      rect(75, 0, 25, 100, '#1A2F48');
      rect(0, 37, 100, 26, '#FFFFFF');
      label('BFC', 50, 51, 22, '#1A2F48');
      break;
    }
    case 'udinese': {
      rect(0, 0, 50, 100, '#111111');
      rect(50, 0, 50, 100, '#FFFFFF');
      circle(50, 50, 33, '#111111', '#D4AF37', 4);
      label('UDI', 50, 51, 26, '#FFFFFF');
      break;
    }
    case 'sassuolo': {
      rect(0, 0, 25, 100, '#00A752');
      rect(25, 0, 25, 100, '#111111');
      rect(50, 0, 25, 100, '#00A752');
      rect(75, 0, 25, 100, '#111111');
      circle(50, 50, 28, '#111111', '#00A752', 3.5);
      label('SAS', 50, 51, 24, '#FFFFFF');
      break;
    }
    case 'sampdoria': {
      rect(0, 0, 100, 100, '#005DAA');
      rect(0, 34, 100, 32, '#FFFFFF');
      rect(0, 40, 100, 8, '#D21034');
      rect(0, 52, 100, 8, '#111111');
      break;
    }
    case 'verona': {
      rect(0, 0, 50, 100, '#00205B');
      rect(50, 0, 50, 100, '#FFCD00');
      circle(50, 50, 32, '#00205B', '#FFCD00', 4);
      label('HV', 50, 51, 29, '#FFCD00');
      break;
    }
    case 'monza': {
      rect(0, 0, 100, 100, '#CE1126');
      rect(41, 0, 18, 100, '#FFFFFF');
      circle(50, 50, 26, '#CE1126', '#FFFFFF', 3.5);
      label('M', 50, 51, 28, '#FFFFFF');
      break;
    }
    case 'empoli': {
      rect(0, 0, 100, 100, '#0057A8');
      rect(0, 36, 100, 28, '#FFFFFF');
      label('EFC', 50, 51, 24, '#0057A8');
      break;
    }
    case 'spezia': {
      rect(0, 0, 100, 100, '#FFFFFF');
      circle(50, 50, 40, '#111111', '#D4AF37', 3.5);
      label('SC', 50, 51, 30, '#FFFFFF');
      break;
    }
    case 'lecce': {
      rect(0, 0, 20, 100, '#FFCE00');
      rect(20, 0, 20, 100, '#D21034');
      rect(40, 0, 20, 100, '#FFCE00');
      rect(60, 0, 20, 100, '#D21034');
      rect(80, 0, 20, 100, '#FFCE00');
      circle(50, 50, 26, '#0A2342', '#FFCE00', 3);
      label('USL', 50, 51, 23, '#FFFFFF');
      break;
    }
    case 'cremonese': {
      rect(0, 0, 25, 100, '#9CA3AF');
      rect(25, 0, 25, 100, '#D21034');
      rect(50, 0, 25, 100, '#9CA3AF');
      rect(75, 0, 25, 100, '#D21034');
      circle(50, 50, 27, '#FFFFFF', '#D21034', 3);
      label('USC', 50, 51, 23, '#D21034');
      break;
    }
    case 'salernitana': {
      rect(0, 0, 100, 100, '#7A1B2E');
      circle(50, 50, 36, undefined, '#D4AF37', 4);
      label('SAL', 50, 51, 26, '#FFFFFF');
      break;
    }
  }

  // Subtle top glossy highlight across badge disc
  const grad = ctx.createLinearGradient(cx, y0, cx, y0 + size);
  grad.addColorStop(0, 'rgba(255,255,255,0.22)');
  grad.addColorStop(0.42, 'rgba(255,255,255,0.03)');
  grad.addColorStop(0.65, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(0,0,0,0.28)');
  ctx.fillStyle = grad;
  ctx.fillRect(x0, y0, size, size);

  ctx.restore();
}

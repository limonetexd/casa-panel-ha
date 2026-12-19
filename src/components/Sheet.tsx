// Hoja que sube desde abajo (como las de iOS). Se cierra con "Listo",
// tocando fuera o arrastrándola hacia abajo desde la barrita de arriba.
import { AnimatePresence, motion, useDragControls } from 'motion/react';
import { useEffect, type ReactNode } from 'react';

interface Props {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}

const SPRING = { type: 'spring', visualDuration: 0.38, bounce: 0.12 } as const;

export function Sheet({ open, title, onClose, children }: Props) {
  const drag = useDragControls();
  // Mientras la hoja está abierta, el panel de detrás no se desplaza (en el iPhone se movía).
  useEffect(() => {
    if (!open) return;
    document.documentElement.classList.add('is-locked');
    return () => document.documentElement.classList.remove('is-locked');
  }, [open]);
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            key="backdrop"
            className="sheet-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            onClick={onClose}
          />
          <motion.div
            key="sheet"
            className="sheet"
            role="dialog"
            aria-label={title}
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={SPRING}
            drag="y"
            dragListener={false}
            dragControls={drag}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0.05, bottom: 0.7 }}
            onDragEnd={(_, info) => {
              if (info.offset.y > 110 || info.velocity.y > 600) onClose();
            }}
          >
            <div className="sheet__handle" onPointerDown={(e) => drag.start(e)}>
              <div className="sheet__grabber" />
              <div className="sheet__header">
                <h2>{title}</h2>
                <button type="button" className="sheet__done" onClick={onClose}>
                  Listo
                </button>
              </div>
            </div>
            <div className="sheet__body">{children}</div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

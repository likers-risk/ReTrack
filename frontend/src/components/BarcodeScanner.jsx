import { createPortal } from "react-dom";
import { useEffect, useRef, useState } from "react";
import { BarcodeDetector, prepareZXingModule } from "barcode-detector/ponyfill";
import zxingWasmUrl from "zxing-wasm/reader/zxing_reader.wasm?url";

// Load the barcode engine from our own site instead of an outside CDN.
prepareZXingModule({
  overrides: {
    locateFile: (path, prefix) =>
      path.endsWith(".wasm") ? zxingWasmUrl : prefix + path,
  },
});

const FORMATS = [
  "ean_13",
  "ean_8",
  "upc_a",
  "upc_e",
  "code_128",
  "code_39",
  "code_93",
  "itf",
  "codabar",
  "qr_code",
];

/**
 * Opens the camera and calls onDetected(code) once a barcode is read.
 * Works on phones and laptops. Needs https (or localhost) for camera access.
 */
// Area of the picture inside the green box (fractions of the video size).
const BOX = { left: 0.1, top: 0.3, width: 0.8, height: 0.4 };

/**
 * Opens the camera and calls onDetected(code) once a barcode is read.
 * Works on phones and laptops. Needs https (or localhost) for camera access.
 *
 * Small barcodes: the camera runs in high resolution, phones zoom in when they can,
 * and the area inside the green box is also scanned enlarged.
 */
export default function BarcodeScanner({ onDetected, onClose }) {
  const videoRef = useRef(null);
  const trackRef = useRef(null);
  const [error, setError] = useState("");
  const [zoom, setZoom] = useState(null); // { min, max, step, value } when the camera supports zoom
  const [torch, setTorch] = useState(null); // true/false when the camera has a flashlight

  useEffect(() => {
    let stream;
    let timer;
    let stopped = false;
    let attempt = 0;
    const detector = new BarcodeDetector({ formats: FORMATS });
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });

    // Draw the green-box area of the video, enlarged `scale` times.
    const boxImage = (video, scale) => {
      const sx = video.videoWidth * BOX.left;
      const sy = video.videoHeight * BOX.top;
      const sw = video.videoWidth * BOX.width;
      const sh = video.videoHeight * BOX.height;
      canvas.width = Math.round(sw * scale);
      canvas.height = Math.round(sh * scale);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(video, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
      return canvas;
    };

    const start = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
            advanced: [{ focusMode: "continuous" }],
          },
          audio: false,
        });
        if (stopped) return;
        const video = videoRef.current;
        video.srcObject = stream;
        await video.play();

        // Zoom and flashlight, on phones that support them.
        const track = stream.getVideoTracks()[0];
        trackRef.current = track;
        const caps = track.getCapabilities ? track.getCapabilities() : {};
        if (caps.zoom && caps.zoom.max > caps.zoom.min) {
          const start = Math.min(caps.zoom.max, Math.max(caps.zoom.min, 2));
          try {
            await track.applyConstraints({ advanced: [{ zoom: start }] });
          } catch {
            // ignore: some cameras refuse
          }
          setZoom({ min: caps.zoom.min, max: caps.zoom.max, step: caps.zoom.step || 0.1, value: start });
        }
        if (caps.torch) setTorch(false);

        const scan = async () => {
          if (stopped) return;
          try {
            if (video.readyState >= 2 && video.videoWidth) {
              // Take turns: whole picture, green box x2, green box x3.
              const step = attempt++ % 3;
              const source = step === 0 ? video : boxImage(video, step === 1 ? 2 : 3);
              const codes = await detector.detect(source);
              if (codes.length > 0 && codes[0].rawValue) {
                stopped = true;
                if (navigator.vibrate) navigator.vibrate(100);
                onDetected(codes[0].rawValue.trim());
                return;
              }
            }
          } catch {
            // ignore a bad frame and keep scanning
          }
          timer = setTimeout(scan, 120);
        };
        scan();
      } catch (err) {
        console.error("Camera error:", err);
        setError(
          err && err.name === "NotAllowedError"
            ? "Camera permission was blocked. Allow camera access in your browser settings and try again."
            : "Could not open the camera on this device."
        );
      }
    };

    start();

    return () => {
      stopped = true;
      clearTimeout(timer);
      if (stream) stream.getTracks().forEach((t) => t.stop());
    };
  }, [onDetected]);

  const changeZoom = async (value) => {
    setZoom((z) => ({ ...z, value }));
    try {
      await trackRef.current?.applyConstraints({ advanced: [{ zoom: value }] });
    } catch {
      // ignore
    }
  };

  const toggleTorch = async () => {
    const next = !torch;
    try {
      await trackRef.current?.applyConstraints({ advanced: [{ torch: next }] });
      setTorch(next);
    } catch {
      // ignore
    }
  };

  // Rendered on top of the whole page (not inside the card), so it is never squeezed or cut off.
  return createPortal(
    <div
      className="modal d-block"
      style={{ backgroundColor: "rgba(0,0,0,0.7)" }}
      onClick={onClose}
    >
      <div
        className="modal-dialog modal-dialog-centered"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-content">
          <div className="modal-header">
            <h5 className="modal-title">
              <i className="fa-solid fa-camera me-2"></i>Scan barcode
            </h5>
            <button type="button" className="btn-close" onClick={onClose} />
          </div>
          <div className="modal-body text-center">
            {error ? (
              <div className="alert alert-danger mb-0">{error}</div>
            ) : (
              <>
                {/* The box follows the video's real shape, so the green area matches what is scanned */}
                <div style={{ position: "relative", display: "inline-block", maxWidth: "100%" }}>
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    style={{
                      display: "block",
                      maxWidth: "100%",
                      maxHeight: "50vh",
                      borderRadius: "8px",
                      background: "#000",
                    }}
                  />
                  <div
                    style={{
                      position: "absolute",
                      left: `${BOX.left * 100}%`,
                      width: `${BOX.width * 100}%`,
                      top: `${BOX.top * 100}%`,
                      height: `${BOX.height * 100}%`,
                      border: "3px solid #22c55e",
                      borderRadius: "8px",
                      pointerEvents: "none",
                    }}
                  />
                </div>

                {(zoom || torch !== null) && (
                  <div className="d-flex align-items-center gap-2 mt-2">
                    {zoom && (
                      <>
                        <i className="fa-solid fa-magnifying-glass-minus text-muted"></i>
                        <input
                          type="range"
                          className="form-range flex-grow-1"
                          min={zoom.min}
                          max={zoom.max}
                          step={zoom.step}
                          value={zoom.value}
                          onChange={(e) => changeZoom(Number(e.target.value))}
                          aria-label="Zoom"
                        />
                        <i className="fa-solid fa-magnifying-glass-plus text-muted"></i>
                      </>
                    )}
                    {torch !== null && (
                      <button
                        type="button"
                        className={`btn btn-sm ${torch ? "btn-warning" : "btn-outline-secondary"}`}
                        onClick={toggleTorch}
                        title="Flashlight"
                      >
                        <i className="fa-solid fa-lightbulb"></i>
                      </button>
                    )}
                  </div>
                )}

                <small className="text-muted d-block mt-2">
                  Fill the green box with the barcode. For small barcodes, zoom in
                  or move a little closer and hold steady.
                </small>
              </>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

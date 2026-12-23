import { useRef, useState } from "react";
import { Upload, Camera } from "lucide-react";
import { cn } from "../utils/cn";
import { T } from '../i18n/language';

/** What can be opened: images and PDFs (by type, or by name when the type is missing). */
function isAccepted(file) {
  return file.type.startsWith('image/') || file.type === 'application/pdf' || /\.(png|jpe?g|webp|tiff?|pdf)$/i.test(file.name);
}

export function FileUpload({ onChange, darkMode = false, onCameraClick }) {
  const [files, setFiles] = useState([]);
  const fileInputRef = useRef(null);

  const handleFileChange = (newFiles) => {
    setFiles((prevFiles) => [...prevFiles, ...newFiles]);
    onChange && onChange(newFiles);
  };

  const handleClick = () => {
    fileInputRef.current?.click();
  };

  // Drag and drop. Several images become several pages; a PDF becomes one
  // page per sheet. The upload card around this also accepts drops, so the
  // events stop here, or a drop would be handled twice.
  const [isDragActive, setDragActive] = useState(false);
  const dragProps = {
    onDragEnter: (e) => { e.preventDefault(); e.stopPropagation(); setDragActive(true); },
    onDragOver: (e) => { e.preventDefault(); e.stopPropagation(); },
    onDragLeave: (e) => {
      e.stopPropagation();
      if (!e.currentTarget.contains(e.relatedTarget)) setDragActive(false);
    },
    onDrop: (e) => {
      e.preventDefault();
      e.stopPropagation();
      setDragActive(false);
      const dropped = Array.from(e.dataTransfer?.files ?? []).filter(isAccepted);
      if (dropped.length) handleFileChange(dropped);
    },
  };

  return (
    <div className="w-full" {...dragProps}>
      <div
        onClick={handleClick}
        className="group/file relative block w-full cursor-pointer overflow-hidden rounded-2xl p-8"
      >
        <input
          ref={fileInputRef}
          id="file-upload-handle"
          type="file"
          accept="image/*,.tif,.tiff,application/pdf"
          multiple
          onChange={(e) => handleFileChange(Array.from(e.target.files || []))}
          className="hidden"
        />
        <div className="absolute inset-0 [mask-image:radial-gradient(ellipse_at_center,white,transparent)]">
          <GridPattern darkMode={darkMode} />
        </div>
        <div className="flex flex-col items-center justify-center">
          <p className={cn(
            "relative z-20 font-sans text-lg font-bold",
            darkMode ? "text-neutral-200" : "text-neutral-700"
          )}>
            <T v={{ ug: 'رەسىم تاللاڭ، سۆرەپ تاشلاڭ ياكى چاپلاڭ', en: 'Choose, drop or paste an image' }} />
          </p>
          <p className={cn(
            "relative z-20 mt-2 font-sans text-sm",
            darkMode ? "text-neutral-400" : "text-neutral-600"
          )}>
            <T v={{ ug: 'PNG، JPG، WebP، TIFF، PDF • كۆپ بەت • Ctrl+V بىلەن چاپلاش', en: 'PNG, JPG, WebP, TIFF, PDF • multiple pages • Ctrl+V to paste' }} />
          </p>
          <div className="relative mx-auto mt-8 w-full max-w-xl">
            {files.length > 0 &&
              files.map((file, idx) => (
                <div
                  key={"file" + idx}
                  className={cn(
                    "animate-fade-in relative z-40 mx-auto mt-4 flex w-full flex-col items-start justify-start overflow-hidden rounded-xl p-4 md:h-24",
                    "shadow-sm",
                    darkMode ? "bg-neutral-900 border border-neutral-800" : "bg-white border border-neutral-200"
                  )}
                >
                  <div className="flex w-full items-center justify-between gap-4">
                    <p
                      className={cn(
                        "max-w-xs truncate text-base",
                        darkMode ? "text-neutral-300" : "text-neutral-700"
                      )}
                    >
                      {file.name}
                    </p>
                    <p
                      className={cn(
                        "w-fit shrink-0 rounded-lg px-2 py-1 text-sm",
                        darkMode ? "bg-neutral-800 text-white" : "bg-neutral-100 text-neutral-600"
                      )}
                    >
                      {(file.size / (1024 * 1024)).toFixed(2)} MB
                    </p>
                  </div>

                  <div className={cn(
                    "mt-2 flex w-full flex-col items-start justify-between text-sm md:flex-row md:items-center",
                    darkMode ? "text-neutral-400" : "text-neutral-600"
                  )}>
                    <p
                      className={cn(
                        "rounded-md px-1 py-0.5",
                        darkMode ? "bg-neutral-800" : "bg-gray-100"
                      )}
                    >
                      {file.type}
                    </p>

                    <p>
                      modified {new Date(file.lastModified).toLocaleDateString()}
                    </p>
                  </div>
                </div>
              ))}
            {!files.length && (
              <div
                className={cn(
                  "relative z-40 mx-auto mt-4 flex h-32 w-full max-w-[8rem] items-center justify-center rounded-xl group-hover/file:shadow-2xl",
                  "transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.3,1.4,0.5,1)] group-hover/file:translate-x-5 group-hover/file:-translate-y-5 group-hover/file:opacity-90 motion-reduce:transition-none",
                  "shadow-[0px_10px_50px_rgba(0,0,0,0.1)]",
                  darkMode ? "bg-neutral-900 border border-neutral-800" : "bg-white border border-neutral-200"
                )}
              >
                {isDragActive ? (
                  <p className="animate-fade-in flex flex-col items-center text-indigo-500">
                    <T v={{ ug: 'تاشلاڭ', en: 'Drop' }} className="text-sm" />
                    <Upload className="h-5 w-5 mt-1" />
                  </p>
                ) : (
                  <Upload className={cn(
                    "h-5 w-5",
                    darkMode ? "text-neutral-300" : "text-neutral-600"
                  )} />
                )}
              </div>
            )}

            {!files.length && (
              <div
                className="absolute inset-0 z-30 mx-auto mt-4 flex h-32 w-full max-w-[8rem] items-center justify-center rounded-xl border border-dashed border-indigo-500 bg-transparent opacity-0 transition-opacity duration-300 group-hover/file:opacity-100"
              ></div>
            )}
          </div>

          {/* Action Buttons */}
          <div className="relative z-20 flex gap-3 mt-8">
            <button
              onClick={(e) => {
                e.stopPropagation();
                fileInputRef.current?.click();
              }}
              className="px-6 py-3 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white rounded-xl font-medium flex items-center gap-2 transition-all duration-300 shadow-lg shadow-indigo-500/25 hover:shadow-indigo-500/40 hover:scale-105"
            >
              <Upload className="w-5 h-5" />
              <T v={{ ug: 'رەسىم يۈكلەش', en: 'Upload' }} />
            </button>
            {onCameraClick && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onCameraClick();
                }}
                className={cn(
                  "px-6 py-3 rounded-xl font-medium flex items-center gap-2 transition-all duration-300",
                  darkMode
                    ? "bg-white/5 hover:bg-white/10 text-white border border-white/10"
                    : "bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200"
                )}
              >
                <Camera className="w-5 h-5" />
                <T v={{ ug: 'كامېرا', en: 'Camera' }} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function GridPattern({ darkMode = false }) {
  const columns = 41;
  const rows = 11;
  return (
    <div className={cn(
      "flex shrink-0 scale-105 flex-wrap items-center justify-center gap-x-px gap-y-px",
      darkMode ? "bg-neutral-900" : "bg-gray-100"
    )}>
      {Array.from({ length: rows }).map((_, row) =>
        Array.from({ length: columns }).map((_, col) => {
          const index = row * columns + col;
          return (
            <div
              key={`${col}-${row}`}
              className={cn(
                "flex h-10 w-10 shrink-0 rounded-[2px]",
                index % 2 === 0
                  ? darkMode ? "bg-neutral-950" : "bg-gray-50"
                  : darkMode
                    ? "bg-neutral-950 shadow-[0px_0px_1px_3px_rgba(0,0,0,1)_inset]"
                    : "bg-gray-50 shadow-[0px_0px_1px_3px_rgba(255,255,255,1)_inset]"
              )}
            />
          );
        })
      )}
    </div>
  );
}

export default FileUpload;

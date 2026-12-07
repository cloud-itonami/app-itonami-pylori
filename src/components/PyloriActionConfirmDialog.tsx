import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import type { PyloriRoute } from "../lib/pylori-osdk-client";

export interface PyloriValidationPreview {
  valid: boolean;
  reason?: string;
  previewLines?: string[];
}

export interface PyloriActionConfirmDialogProps<TParams> {
  title: string;
  triggerLabel: string;
  confirmLabel?: string;
  cancelLabel?: string;
  initialText?: string;
  textLabel?: string;
  textPlaceholder?: string;
  showTextInput?: boolean;
  buildParameters: (inputText: string) => TParams;
  validateDryRun: (params: TParams) => Promise<PyloriValidationPreview>;
  applyAction: (params: TParams) => Promise<void>;
  getCurrentRoute?: () => PyloriRoute;
  runWithBoundRoute?: <T>(route: PyloriRoute, fn: () => Promise<T>) => Promise<T>;
  disabled?: boolean;
  triggerVariant?: "default" | "primary";
  onCommitted?: () => void;
}

export function PyloriActionConfirmDialog<TParams>({
  title,
  triggerLabel,
  confirmLabel = "実行を確定",
  cancelLabel = "キャンセル",
  initialText = "",
  textLabel = "入力内容",
  textPlaceholder = "入力してください",
  showTextInput = true,
  buildParameters,
  validateDryRun,
  applyAction,
  getCurrentRoute,
  runWithBoundRoute,
  disabled = false,
  triggerVariant = "primary",
  onCommitted,
}: PyloriActionConfirmDialogProps<TParams>) {
  const inputId = useId();
  const titleId = useId();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const cancelRef = useRef<HTMLButtonElement | null>(null);
  const confirmRef = useRef<HTMLButtonElement | null>(null);
  const alertRef = useRef<HTMLDivElement | null>(null);

  const [inputText, setInputText] = useState(initialText);
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<"idle" | "validating" | "submitting" | "success" | "error">("idle");
  const [preview, setPreview] = useState<PyloriValidationPreview | null>(null);
  const [validatedBinding, setValidatedBinding] = useState<{
    params: TParams;
    route: PyloriRoute;
  } | null>(null);
  const [errorSummary, setErrorSummary] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    setInputText(initialText);
    setValidatedBinding(null);
  }, [initialText]);

  useEffect(() => {
    if (open) {
      confirmRef.current?.focus();
    }
  }, [open]);

  useEffect(() => {
    if (!open && phase === "error" && errorSummary) {
      alertRef.current?.focus();
    }
  }, [open, phase, errorSummary]);

  async function handleOpenPreview() {
    setErrorSummary(null);
    setStatusMessage(null);
    setValidatedBinding(null);
    setPhase("validating");
    try {
      const routeAtValidation: PyloriRoute = getCurrentRoute ? getCurrentRoute() : "local-inprocess";
      const params = buildParameters(inputText);
      const runValidation = () => validateDryRun(params);
      const result = runWithBoundRoute
        ? await runWithBoundRoute(routeAtValidation, runValidation)
        : await runValidation();
      setPreview(result);
      if (!result.valid) {
        setPhase("error");
        setErrorSummary(result.reason ?? "OSDK 事前検証 (VALIDATE_ONLY) に失敗しました。");
        return;
      }
      setValidatedBinding({ params, route: routeAtValidation });
      setPhase("idle");
      setOpen(true);
    } catch (error) {
      setPhase("error");
      setErrorSummary(error instanceof Error ? error.message : String(error));
    }
  }

  function handleClose() {
    setOpen(false);
    setValidatedBinding(null);
    triggerRef.current?.focus();
  }

  function handleInputKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    const native = event.nativeEvent as unknown as { isComposing?: boolean; keyCode?: number };
    if (event.key === "Enter" && !native.isComposing && native.keyCode !== 229) {
      event.preventDefault();
      void handleOpenPreview();
    }
  }

  function handleDialogKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      handleClose();
      return;
    }
    if (event.key === "Tab") {
      const focusables = [cancelRef.current, confirmRef.current].filter(
        (el): el is HTMLButtonElement => Boolean(el && !el.disabled),
      );
      if (focusables.length === 0) return;
      event.preventDefault();
      const active = document.activeElement;
      const currentIndex = focusables.indexOf(active as HTMLButtonElement);
      const nextIndex = event.shiftKey
        ? currentIndex <= 0
          ? focusables.length - 1
          : currentIndex - 1
        : currentIndex === -1 || currentIndex >= focusables.length - 1
          ? 0
          : currentIndex + 1;
      focusables[nextIndex]?.focus();
    }
  }

  async function handleConfirmCommit() {
    setErrorSummary(null);
    const binding = validatedBinding;
    if (!binding) {
      setOpen(false);
      setPhase("error");
      setErrorSummary("事前検証の束縛情報が無効なため実行を中止しました。");
      return;
    }

    const currentRoute: PyloriRoute = getCurrentRoute ? getCurrentRoute() : binding.route;
    if (currentRoute !== binding.route) {
      setOpen(false);
      setValidatedBinding(null);
      setPhase("error");
      setErrorSummary(
        `接続経路が事前検証時 (${binding.route}) から変更されたため (${currentRoute})、書き込みを中止しました。`,
      );
      return;
    }

    setPhase("submitting");
    try {
      const runApply = () => applyAction(binding.params);
      if (runWithBoundRoute) {
        await runWithBoundRoute(binding.route, runApply);
      } else {
        await runApply();
      }
      setOpen(false);
      setValidatedBinding(null);
      setPhase("success");
      setStatusMessage(`${title}: OSDK Action を実行・監査記録しました (${binding.route})`);
      onCommitted?.();
      triggerRef.current?.focus();
    } catch (error) {
      setOpen(false);
      setValidatedBinding(null);
      setPhase("error");
      setErrorSummary(error instanceof Error ? error.message : String(error));
    }
  }

  const triggerClass =
    triggerVariant === "primary" ? "pylori-btn pylori-btn--primary" : "pylori-btn";

  return (
    <div className="pylori-action-confirm">
      <div className="pylori-action-row">
        {showTextInput && (
          <div className="pylori-field">
            <label htmlFor={inputId}>{textLabel}</label>
            <input
              id={inputId}
              className="pylori-input"
              type="text"
              value={inputText}
              placeholder={textPlaceholder}
              disabled={disabled || phase === "validating" || phase === "submitting" || open}
              onChange={(e) => {
                setInputText(e.target.value);
                setValidatedBinding(null);
              }}
              onKeyDown={handleInputKeyDown}
            />
          </div>
        )}
        <button
          ref={triggerRef}
          type="button"
          className={triggerClass}
          disabled={disabled || phase === "validating" || phase === "submitting"}
          onClick={() => void handleOpenPreview()}
        >
          {phase === "validating" ? "事前検証中..." : triggerLabel}
        </button>
      </div>

      {errorSummary && (
        <div ref={alertRef} role="alert" tabIndex={-1} className="pylori-alert">
          {errorSummary}
        </div>
      )}

      {statusMessage && (
        <div role="status" className="pylori-status">
          {statusMessage}
        </div>
      )}

      {open && (
        <div className="pylori-dialog-backdrop" role="presentation">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            className="pylori-dialog"
            onKeyDown={handleDialogKeyDown}
          >
            <h3 id={titleId}>{title} — 実行確認 (OSDK VALIDATE_ONLY 済)</h3>
            <p className="pylori-muted">
              接続経路: <strong>{validatedBinding?.route ?? "local-inprocess"}</strong>（検証時と一致しない場合は fail-closed 停止）
            </p>
            {preview?.previewLines && preview.previewLines.length > 0 && (
              <ul>
                {preview.previewLines.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            )}
            <div className="pylori-dialog-actions">
              <button
                ref={cancelRef}
                type="button"
                className="pylori-btn"
                disabled={phase === "submitting"}
                onClick={handleClose}
              >
                {cancelLabel}
              </button>
              <button
                ref={confirmRef}
                type="button"
                className="pylori-btn pylori-btn--primary"
                disabled={phase === "submitting"}
                onClick={() => void handleConfirmCommit()}
              >
                {phase === "submitting" ? "適用中..." : confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

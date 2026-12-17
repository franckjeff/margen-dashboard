import { useNotice } from "../../components/Notice";

// A money amount typed in a box: a number of dollars with up to 2 decimals, or null.
export const parseMoney = (text: string) => (/^\d{1,7}(\.\d{1,2})?$/.test(text.trim()) ? Number(text.trim()) : null);
export const parseCount = (text: string) => (/^\d{1,5}$/.test(text.trim()) && Number(text) >= 1 ? Number(text) : null);

// A box saved when it's left (or Enter is pressed); a value that isn't valid puts the saved one back, with a message.
export function SavedInput({
  value,
  label,
  parse,
  rule,
  save,
  className,
  disabled,
}: {
  value: string;
  label: string;
  parse: (text: string) => unknown;
  rule: string;
  save: (text: string) => void;
  className?: string;
  disabled?: boolean;
}) {
  const { notify } = useNotice();
  return (
    <input
      // Remounts with the saved value whenever it changes.
      key={value}
      className={className}
      defaultValue={value}
      aria-label={label}
      disabled={disabled}
      inputMode={className?.includes("qty") ? "decimal" : undefined}
      onBlur={(event) => {
        const text = event.target.value.trim();
        if (text === value) return;
        if (parse(text) === null) {
          event.target.value = value;
          return notify("error", rule);
        }
        save(text);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
      }}
    />
  );
}

export const MONEY_RULE = "Enter a price in dollars, like 27 or 27.50.";
export const COUNT_RULE = "Enter a whole number of pieces from 1 to 99999.";

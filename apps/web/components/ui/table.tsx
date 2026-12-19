import { cx } from "@/lib/format";

export function Table({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cx("overflow-x-auto", className)}>
      <table className="w-full border-collapse text-[13.5px]">{children}</table>
    </div>
  );
}

export function THead({ children }: { children: React.ReactNode }) {
  return <thead className="border-b border-line bg-[#fafaf7] text-left">{children}</thead>;
}

export function Th({ children, className, align }: { children?: React.ReactNode; className?: string; align?: "right" | "center" }) {
  return (
    <th
      className={cx(
        "h-9 px-4 text-[11.5px] font-medium uppercase tracking-[0.04em] text-muted whitespace-nowrap",
        align === "right" && "text-right",
        align === "center" && "text-center",
        className,
      )}
    >
      {children}
    </th>
  );
}

export function Tr({ children, className, onClick }: { children: React.ReactNode; className?: string; onClick?: () => void }) {
  return (
    <tr
      onClick={onClick}
      className={cx("border-b border-line last:border-0", onClick && "cursor-pointer hover:bg-[#fafaf7]", className)}
    >
      {children}
    </tr>
  );
}

export function Td({
  children,
  className,
  align,
  mono,
  colSpan,
}: {
  children?: React.ReactNode;
  className?: string;
  align?: "right" | "center";
  mono?: boolean;
  colSpan?: number;
}) {
  return (
    <td
      colSpan={colSpan}
      className={cx(
        "h-11 px-4 align-middle text-ink",
        align === "right" && "text-right",
        align === "center" && "text-center",
        mono && "font-mono text-[12.5px]",
        className,
      )}
    >
      {children}
    </td>
  );
}

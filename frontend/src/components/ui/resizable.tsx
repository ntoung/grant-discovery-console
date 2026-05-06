import type { ComponentProps } from "react"

import { GripVertical } from "lucide-react"

import { cn } from "@/lib/utils"

import { Group, Panel, Separator } from "react-resizable-panels"

export function ResizablePanelGroup({
  className,
  ...props
}: ComponentProps<typeof Group>) {
  return <Group className={cn("flex size-full min-h-0", className)} {...props} />
}

export function ResizablePanel(props: ComponentProps<typeof Panel>) {
  return <Panel {...props} />
}

export function ResizableHandle({
  className,
  withHandle,
  ...props
}: ComponentProps<typeof Separator> & {
  withHandle?: boolean
}) {
  return (
    <Separator
      {...props}
      className={cn(
        "relative flex w-px shrink-0 justify-center bg-border px-1 transition-colors",
        "outline-none after:absolute after:inset-y-0 after:left-1/2 after:z-10 after:w-8 after:-translate-x-1/2",
        "focus-visible:bg-ring/50 focus-visible:ring-[3px] focus-visible:ring-ring/40",
        className,
      )}
    >
      {withHandle ? (
        <span className="border-border bg-muted relative z-20 flex size-9 items-center justify-center rounded-md border shadow-sm">
          <GripVertical className="text-muted-foreground size-3.5 shrink-0" />
        </span>
      ) : null}
    </Separator>
  )
}

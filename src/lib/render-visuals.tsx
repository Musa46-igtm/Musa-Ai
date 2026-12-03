import { useState } from "react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { Carousel, CarouselContent, CarouselItem, CarouselPrevious, CarouselNext } from "@/components/ui/carousel";
import { Card, CardContent } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

export type RenderItem = { label: string; detail?: string; value?: number };

export function RenderChart({ items }: { items: RenderItem[] }) {
  return (
    <ChartContainer config={{ value: { label: "Value", color: "var(--accent)" } }} className="musa-chart-preview">
      <BarChart accessibilityLayer data={items} margin={{ top: 8, right: 8, left: 0, bottom: 4 }} layout="horizontal">
        <CartesianGrid vertical={false} stroke="var(--glass-border)" />
        <XAxis dataKey="label" tickLine={false} axisLine={false} tickFormatter={label => String(label).slice(0, 12)} />
        <YAxis tickLine={false} axisLine={false} width={42} />
        <ChartTooltip cursor={{ fill: "var(--glass-bg)" }} content={<ChartTooltipContent />} />
        <Bar dataKey="value" fill="var(--color-value)" radius={[5, 5, 0, 0]} isAnimationActive={false} />
      </BarChart>
    </ChartContainer>
  );
}

export function RenderCarousel({ items }: { items: RenderItem[] }) {
  const [count] = useState(items.length);
  return (
    <TooltipProvider delayDuration={400}>
      <Carousel opts={{ align: "start", containScroll: "trimSnaps" }} className="musa-embla">
        <CarouselContent>
          {items.map((item, index) => (
            <CarouselItem className="musa-embla-slide" key={index}>
              <Card className="musa-embla-card"><CardContent><strong>{item.label}</strong>{item.detail && <p>{item.detail}</p>}</CardContent></Card>
            </CarouselItem>
          ))}
        </CarouselContent>
        <div className="musa-embla-controls">
          <span>{count} items</span>
          <Tooltip><TooltipTrigger asChild><CarouselPrevious /></TooltipTrigger><TooltipContent>Previous card</TooltipContent></Tooltip>
          <Tooltip><TooltipTrigger asChild><CarouselNext /></TooltipTrigger><TooltipContent>Next card</TooltipContent></Tooltip>
        </div>
      </Carousel>
    </TooltipProvider>
  );
}

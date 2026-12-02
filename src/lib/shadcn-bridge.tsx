import { createElement, type ElementType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Card, CardHeader, CardContent, CardFooter, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import "../styles/shadcn.css";

const primitives: Record<string, ElementType> = {
  card: Card, header: CardHeader, content: CardContent, footer: CardFooter,
  title: CardTitle, badge: Badge, button: Button, textarea: Textarea,
  input: Input, skeleton: Skeleton,
};

/* Render the upstream components as DOM elements. The existing conversation
   controller owns their event handlers and lifecycle in both build formats. */
window.musaUiElement = (name, className) => {
  const Component = primitives[name];
  if (!Component) throw new Error("Unknown UI component");
  const template = document.createElement("template");
  const props = name === "button" ? { className, variant: "ghost", type: "button" }
    : name === "badge" ? { className, variant: "outline" } : { className };
  template.innerHTML = renderToStaticMarkup(createElement(Component, props));
  const element = template.content.firstElementChild;
  if (!(element instanceof HTMLElement)) throw new Error("Invalid UI component");
  return element;
};

import { useState, useMemo, Component, type ReactNode } from "react";
import { ReactFlow, ReactFlowProvider, Background, Controls, MiniMap, Handle, Position, MarkerType, useNodesState, useReactFlow, type Node, type Edge, type NodeProps } from "@xyflow/react";
import dagre from "@dagrejs/dagre";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Download, Workflow, X, Search, RotateCcw, ArrowUpRight, LayoutGrid, Maximize2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { ButtonGroup } from "@/components/ui/button-group";
import { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import "@xyflow/react/dist/style.css";
import "./flow-diagram.css";

export type FlowGraph = {title:string;direction:string;nodes:{id:string;label:string;detail:string;kind:string}[];edges:{source:string;target:string;label:string}[]};
type FlowNode = Node<{label:string;detail:string;kind:string;horizontal:boolean}, "musa">;
const W=224,H=112;
class FlowErrorBoundary extends Component<{children:ReactNode;fallback:ReactNode},{failed:boolean}> {
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true};}
  render(){return this.state.failed?this.props.fallback:this.props.children;}
}
export function layoutGraph(graph: FlowGraph, direction: string): FlowNode[] {
  const g = new dagre.graphlib.Graph({multigraph:true}).setDefaultEdgeLabel(()=>({}));
  g.setGraph({rankdir:direction, nodesep:38, ranksep:75, marginx:24, marginy:24});
  graph.nodes.forEach(n=>g.setNode(n.id,{width:W,height:H}));
  graph.edges.forEach((e,i)=>g.setEdge(e.source,e.target,{},String(i)));
  dagre.layout(g);
  return graph.nodes.map(n=>{const p=g.node(n.id);return {id:n.id,type:"musa",position:{x:p.x-W/2,y:p.y-H/2},data:{...n,horizontal:direction==="LR"},style:{width:W,height:H}};});
}
function FlowCard({data,selected}:NodeProps<FlowNode>) {
  return <Card className={"musa-flow-node "+(selected?"selected":"")} data-kind={data.kind}>
    <Handle type="target" position={data.horizontal?Position.Left:Position.Top} isConnectable={false}/>
    <Badge variant="outline">{data.kind}</Badge><strong>{data.label}</strong>
    {data.detail && <span>{data.detail}</span>}
    <Handle type="source" position={data.horizontal?Position.Right:Position.Bottom} isConnectable={false}/>
  </Card>;
}
const nodeTypes={musa:FlowCard};
function downloadGraph(graph:FlowGraph,positions?:{id:string;x:number;y:number}[]){
  const blob=new Blob([JSON.stringify({...graph,...(positions?{positions}:{})},null,2)],{type:"application/json"});
  const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=(graph.title.replace(/[^a-z0-9]+/gi,"-").slice(0,60)||"diagram")+".json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}

function FlowThumbnail({ graph }: { graph: FlowGraph }) {
  const nodes = useMemo(() => layoutGraph(graph, graph.direction), [graph]);
  const positions = new Map(nodes.map(node => [node.id, node.position]));
  const horizontal = graph.direction === "LR";
  const width = Math.max(...nodes.map(node => node.position.x + W), W) + 20;
  const height = Math.max(...nodes.map(node => node.position.y + H), H) + 20;
  return (
    <svg className="musa-flow-thumbnail" viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      {graph.edges.map((edge, index) => {
        const from = positions.get(edge.source)!;
        const to = positions.get(edge.target)!;
        const x1 = from.x + (horizontal ? W : W / 2);
        const y1 = from.y + (horizontal ? H / 2 : H - 22);
        const x2 = to.x + (horizontal ? 0 : W / 2);
        const y2 = to.y + (horizontal ? H / 2 : 22);
        const bend = horizontal
          ? `C ${(x1 + x2) / 2} ${y1}, ${(x1 + x2) / 2} ${y2}`
          : `C ${x1} ${(y1 + y2) / 2}, ${x2} ${(y1 + y2) / 2}`;
        return <path key={index} className="musa-flow-thumb-edge" d={`M ${x1} ${y1} ${bend} ${x2} ${y2}`}/>;
      })}
      {nodes.map(({ id, position, data }) => (
        <g key={id} className="musa-flow-thumb-node" data-kind={data.kind} transform={`translate(${position.x} ${position.y})`}>
          <rect x="0" y="22" width={W} height={H - 44} rx="14"/>
          <circle cx="20" cy={H / 2} r="5"/>
          <text x="35" y={H / 2} dominantBaseline="middle">
            {data.label.length > 22 ? data.label.slice(0, 21) + "…" : data.label}
          </text>
        </g>
      ))}
    </svg>
  );
}
function Workspace({graph}:{graph:FlowGraph}) {
  const [direction,setDirection]=useState(graph.direction);
  const [nodes,setNodes,onNodesChange]=useNodesState(useMemo(()=>layoutGraph(graph,graph.direction),[graph]));
  const [active,setActive]=useState<string|null>(null);
  const [query,setQuery]=useState("");
  const {fitView,setCenter}=useReactFlow<FlowNode,Edge>();
  const edges=useMemo<Edge[]>(()=>graph.edges.map((e,i)=>({...e,id:"edge-"+i,type:"smoothstep",markerEnd:{type:MarkerType.ArrowClosed},label:e.label||undefined})),[graph]);
  function relayout(next:string){setDirection(next);setNodes(layoutGraph(graph,next));requestAnimationFrame(()=>void fitView({padding:.2,duration:200}));}
  const selected=graph.nodes.find(n=>n.id===active);
  const matches=graph.nodes.filter(n=> (n.label+" "+n.detail).toLowerCase().includes(query.toLowerCase()));
  function exportGraph(){
    downloadGraph({...graph,direction},nodes.map(n=>({id:n.id,...n.position})));
  }
  function focus(id:string){const n=nodes.find(n=>n.id===id);if(n){setActive(id);void setCenter(n.position.x+W/2,n.position.y+H/2,{zoom:1,duration:200});}}
  return <div className="musa-flow-workspace">
    <div className="musa-flow-tools"><TooltipProvider delayDuration={300}>
      <ButtonGroup className="musa-flow-button-group">
        <Button variant="outline" size="sm" onClick={()=>relayout(direction==="TB"?"LR":"TB")}><LayoutGrid size={15}/> {direction==="TB"?"Vertical":"Horizontal"}</Button>
        <Tooltip><TooltipTrigger asChild><Button variant="outline" size="icon-sm" aria-label="Reset layout" onClick={()=>relayout(direction)}><RotateCcw size={15}/></Button></TooltipTrigger><TooltipContent>Reset layout</TooltipContent></Tooltip>
        <Tooltip><TooltipTrigger asChild><Button variant="outline" size="icon-sm" aria-label="Fit diagram" onClick={()=>void fitView({padding:.2,duration:200})}><Maximize2 size={15}/></Button></TooltipTrigger><TooltipContent>Fit diagram</TooltipContent></Tooltip>
      </ButtonGroup>
      <div className="musa-flow-search"><Search size={15}/><Input aria-label="Find node" placeholder="Find a node…" value={query} onChange={e=>setQuery(e.target.value)}/></div>
      {query&&<select aria-label="Matching nodes" value={active||""} onChange={e=>focus(e.target.value)}><option value="">Choose result ({matches.length})</option>{matches.map(n=><option key={n.id} value={n.id}>{n.label}</option>)}</select>}
      <Button variant="outline" size="sm" onClick={exportGraph}><Download size={15}/> Export</Button>
    </TooltipProvider></div>
    <div className="musa-flow-canvas"><ReactFlow<FlowNode,Edge> nodes={nodes} edges={edges} nodeTypes={nodeTypes} onNodesChange={onNodesChange} onNodeClick={(_,n)=>setActive(n.id)} onPaneClick={()=>setActive(null)} nodesConnectable={false} nodesDraggable elementsSelectable deleteKeyCode={null} fitView fitViewOptions={{padding:.2,minZoom:.35}} minZoom={.05} maxZoom={4} onlyRenderVisibleElements>
      <Background gap={20} size={1}/><Controls showInteractive={false}/><MiniMap pannable zoomable nodeColor={()=>"#729b8b"}/>
    </ReactFlow></div>
    {selected&&<div className="musa-flow-inspector"><Badge>{selected.kind}</Badge><strong>{selected.label}</strong><span>{selected.detail||"No additional details."}</span><Button size="sm" variant="ghost" onClick={()=>setActive(null)}>Close</Button></div>}
  </div>;
}
export function FlowDiagram({graph}:{graph:FlowGraph}) {
  const [open,setOpen]=useState(false);
  return <FlowErrorBoundary fallback={<div role="status"><p>Interactive view unavailable. Static flowchart preview:</p><FlowThumbnail graph={graph}/><ul>{graph.nodes.map(n=><li key={n.id}>{n.label}: {n.detail}</li>)}</ul><ul>{graph.edges.map((e,i)=><li key={i}>{graph.nodes.find(n=>n.id===e.source)?.label} → {graph.nodes.find(n=>n.id===e.target)?.label} {e.label}</li>)}</ul></div>}>
    <div className="render-output-head">
      <span className="render-output-icon" aria-hidden="true"><Workflow size={21}/></span>
      <div className="render-output-heading">
        <strong>{graph.title}</strong>
        <span>{graph.nodes.length} {graph.nodes.length === 1 ? "node" : "nodes"} · {graph.edges.length} {graph.edges.length === 1 ? "connection" : "connections"}</span>
      </div>
      <Button className="diagram-action" variant="outline" size="sm" aria-label="Download diagram JSON" onClick={()=>downloadGraph(graph)}>
        <Download size={15}/> JSON
      </Button>
    </div>
    <button type="button" className="diagram-preview" onClick={()=>setOpen(true)} aria-label={`Open diagram: ${graph.title}`}>
      <span className="diagram-preview-canvas"><FlowThumbnail graph={graph}/></span>
      <span className="diagram-expand-hint">Open diagram <ArrowUpRight size={15} aria-hidden="true"/></span>
    </button>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent className="musa-diagram-dialog musa-flow-dialog" showCloseButton={false}><div className="diagram-dialog-heading musa-flow-heading"><span className="musa-diagram-file-icon"><Workflow size={20}/></span><div><DialogTitle>{graph.title}</DialogTitle><DialogDescription>{graph.nodes.length} nodes · {graph.edges.length} connections</DialogDescription></div><Button className="musa-viewer-close" variant="ghost" size="icon" aria-label="Close diagram" onClick={()=>setOpen(false)}><X size={21}/></Button></div><ReactFlowProvider><Workspace graph={graph}/></ReactFlowProvider></DialogContent></Dialog>
  </FlowErrorBoundary>;
}

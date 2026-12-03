import { useState, useMemo, Component, type ReactNode } from "react";
import { ReactFlow, ReactFlowProvider, Background, Controls, MiniMap, Handle, Position, MarkerType, useNodesState, useReactFlow, type Node, type Edge, type NodeProps } from "@xyflow/react";
import dagre from "@dagrejs/dagre";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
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
    const blob=new Blob([JSON.stringify({...graph,direction,positions:nodes.map(n=>({id:n.id,...n.position}))},null,2)],{type:"application/json"});
    const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="musa-diagram.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function focus(id:string){const n=nodes.find(n=>n.id===id);if(n){setActive(id);void setCenter(n.position.x+W/2,n.position.y+H/2,{zoom:1,duration:200});}}
  return <div className="musa-flow-workspace">
    <div className="musa-flow-tools"><Button variant="outline" size="sm" onClick={()=>relayout(direction==="TB"?"LR":"TB")}>Layout: {direction==="TB"?"Vertical":"Horizontal"}</Button><Button variant="ghost" size="sm" onClick={()=>relayout(direction)}>Reset layout</Button><Button variant="ghost" size="sm" onClick={exportGraph}>Export graph</Button><input aria-label="Find node" placeholder="Find a node…" value={query} onChange={e=>setQuery(e.target.value)}/>{query&&<select aria-label="Matching nodes" value={active||""} onChange={e=>focus(e.target.value)}><option value="">Choose result ({matches.length})</option>{matches.map(n=><option key={n.id} value={n.id}>{n.label}</option>)}</select>}</div>
    <div className="musa-flow-canvas"><ReactFlow<FlowNode,Edge> nodes={nodes} edges={edges} nodeTypes={nodeTypes} onNodesChange={onNodesChange} onNodeClick={(_,n)=>setActive(n.id)} onPaneClick={()=>setActive(null)} nodesConnectable={false} nodesDraggable elementsSelectable deleteKeyCode={null} fitView fitViewOptions={{padding:.2,minZoom:.35}} minZoom={.05} maxZoom={4} onlyRenderVisibleElements>
      <Background gap={20} size={1}/><Controls showInteractive={false}/><MiniMap pannable zoomable nodeColor={()=>"#729b8b"}/>
    </ReactFlow></div>
    {selected&&<div className="musa-flow-inspector"><Badge>{selected.kind}</Badge><strong>{selected.label}</strong><span>{selected.detail||"No additional details."}</span><Button size="sm" variant="ghost" onClick={()=>setActive(null)}>Close</Button></div>}
  </div>;
}
export function FlowDiagram({graph}:{graph:FlowGraph}) {
  const [open,setOpen]=useState(false);
  return <FlowErrorBoundary fallback={<div role="status">Interactive diagram unavailable. <ul>{graph.nodes.map(n=><li key={n.id}>{n.label}: {n.detail}</li>)}</ul><ul>{graph.edges.map((e,i)=><li key={i}>{graph.nodes.find(n=>n.id===e.source)?.label} → {graph.nodes.find(n=>n.id===e.target)?.label} {e.label}</li>)}</ul></div>}><div className="musa-flow-preview"><div className="musa-flow-preview-graphic" inert><ReactFlowProvider><Preview graph={graph}/></ReactFlowProvider></div><button type="button" className="musa-flow-preview-footer" onClick={()=>setOpen(true)} aria-label="Open interactive diagram">{graph.nodes.length} nodes · {graph.edges.length} connections <strong>↗ Open diagram</strong></button></div>
  <Dialog open={open} onOpenChange={setOpen}><DialogContent className="musa-diagram-dialog"><div className="diagram-dialog-heading"><DialogTitle>{graph.title}</DialogTitle><DialogDescription>Drag nodes, zoom, search and explore connections.</DialogDescription></div><ReactFlowProvider><Workspace graph={graph}/></ReactFlowProvider></DialogContent></Dialog></FlowErrorBoundary>;
}
function Preview({graph}:{graph:FlowGraph}) {
  const nodes=useMemo(()=>layoutGraph(graph,graph.direction),[graph]);
  const edges=useMemo(()=>graph.edges.map((e,i)=>({...e,id:"preview-"+i,label:e.label||undefined,type:"smoothstep",markerEnd:{type:MarkerType.ArrowClosed}})),[graph]);
  return <ReactFlow<FlowNode,Edge> nodes={nodes} edges={edges} nodeTypes={nodeTypes} fitView fitViewOptions={{padding:.15}} minZoom={.05} nodesDraggable={false} nodesConnectable={false} elementsSelectable={false} panOnDrag={false} zoomOnScroll={false} zoomOnPinch={false} zoomOnDoubleClick={false} preventScrolling={false}><Background gap={20} size={1}/></ReactFlow>;
}

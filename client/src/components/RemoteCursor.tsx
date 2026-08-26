interface RemoteCursorProps {
  username: string;
  color: string;
  x: number;
  y: number;
}

export default function RemoteCursor({ username, color, x, y }: RemoteCursorProps) {
  return (
    <div 
      className="pointer-events-none absolute z-50 transition-all duration-100 ease-out"
      style={{ left: x, top: y }}
    >
      {/* The Caret Line */}
      <div 
        className="h-6 w-[2px]" 
        style={{ backgroundColor: color }}
      />
      
      {/* The Label */}
      <div 
        className="absolute left-0 top-[-20px] whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-bold text-white shadow-sm"
        style={{ backgroundColor: color }}
      >
        {username}
      </div>
    </div>
  );
}

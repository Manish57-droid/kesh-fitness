"use client";
import { RotateCw } from "lucide-react";

export default function RetryButton() {
  return (
    <button onClick={() => window.location.reload()} className="btn-primary">
      <RotateCw className="h-4 w-4" /> Try again
    </button>
  );
}

import ArchiveImage from "./components/archive-image";
export default function Startup() {
  return (
    <div className="pa-splash" role="status">
      <ArchiveImage src="/icon-192.png" width={86} height={86} alt=""/>
      <strong>PITCH ARCHIVE</strong>
      <small>読み込み中…</small>
    </div>
  );
}

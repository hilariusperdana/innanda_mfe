import React from "react";

interface Props {
  children: React.ReactNode;
  judul?: string;
}

interface State {
  galat: Error | null;
}

export default class BatasGalat extends React.Component<Props, State> {
  state: State = { galat: null };

  static getDerivedStateFromError(galat: Error): State {
    return { galat };
  }

  render() {
    if (!this.state.galat) return this.props.children;
    return (
      <div role="alert" className="dbx-kosong">
        <b>{this.props.judul || "Komponen gagal ditampilkan"}</b>
        <span style={{ display: "block", marginBottom: 10 }}>{this.state.galat.message || "Terjadi kesalahan saat memuat komponen."}</span>
        <button type="button" className="dbx-tombol" onClick={() => this.setState({ galat: null })}>Coba lagi</button>
      </div>
    );
  }
}

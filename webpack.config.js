const path = require("path");
const HtmlWebpackPlugin = require("html-webpack-plugin");
const { ModuleFederationPlugin } = require("webpack").container;

module.exports = (_env, argv) => ({
  entry: "./src/index.js",
  output: {
    path: path.resolve(__dirname, "docs"),
    filename: "[name].[contenthash].js",
    publicPath: "auto", // mengikuti lokasi remoteEntry.js
    uniqueName: "inn_opname",
    clean: false, // berkas lama diatur scripts/rilis.mjs supaya remoteEntry.js yang masih tersimpan di browser tidak putus
  },
  devtool: argv.mode === "production" ? false : "source-map",
  resolve: {
    extensions: [".tsx", ".ts", ".jsx", ".js"],
  },
  module: {
    rules: [
      {
        test: /\.(ts|tsx|js|jsx)$/,
        exclude: /node_modules/,
        use: {
          loader: "babel-loader",
          options: {
            presets: [
              ["@babel/preset-env", { targets: "defaults" }],
              // JSX klasik: elemen dibuat oleh React milik host, jadi aman bila versi React App berubah.
              ["@babel/preset-react", { runtime: "classic" }],
              "@babel/preset-typescript",
            ],
          },
        },
      },
    ],
  },
  plugins: [
    new ModuleFederationPlugin({
      name: "inn_opname",
      filename: "remoteEntry.js",
      exposes: {
        // Field form
        "./dynamic_table": "./src/mfe/DynamicTableField.tsx",
        "./doc_generator": "./src/mfe/DocGeneratorField.tsx",
        "./pemilih_data": "./src/mfe/pemilih-data/PemilihData.jsx",
        "./dokumen_boq": "./src/mfe/DokumenBoqField.tsx",
        "./opname_table_field": "./src/mfe/OpnameTableField.tsx",
        // Halaman (External Page)
        "./dashboard_viewer": "./src/external-pages/dashboard/Dashboard.jsx",
        "./document_viewer": "./src/external-pages/DocumentViewerPage.tsx",
        "./project_preview": "./src/external-pages/ProjectPreviewPage.tsx",
        "./pindah_buku": "./src/external-pages/PindahBukuPage.tsx",
        "./history_viewer": "./src/external-pages/HistoryViewerPage.tsx",
        "./table_preset_builder": "./src/external-pages/TablePresetBuilderPage.tsx",
      },
      shared: {
        react: { singleton: true, requiredVersion: false },
        "react-dom": { singleton: true, requiredVersion: false },
        "react-hook-form": { singleton: true, requiredVersion: false },
      },
    }),
    new HtmlWebpackPlugin({ template: "./src/pratinjau/index.html", chunks: ["main"] }),
  ],
  devServer: { port: 3099, headers: { "Access-Control-Allow-Origin": "*" }, static: { directory: path.resolve(__dirname, "templates"), publicPath: "/templates" } },
  performance: { hints: false },
});

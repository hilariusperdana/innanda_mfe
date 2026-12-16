const path = require("path");
const HtmlWebpackPlugin = require("html-webpack-plugin");
const { ModuleFederationPlugin } = require("webpack").container;

module.exports = {
  entry: "./src/index.js",
  output: {
    path: path.resolve(__dirname, "docs"),
    filename: "[name].[contenthash].js",
    publicPath: "auto",
    clean: true,
  },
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
              ["@babel/preset-react", { runtime: "automatic" }],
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
        // MFE Form Fields
        "./dynamic_table": "./src/mfe/DynamicTableField.tsx",
        "./doc_generator": "./src/mfe/DocGeneratorField.tsx",
        "./dokumen_boq": "./src/mfe/DokumenBoqField.tsx",
        "./opname_table_field": "./src/mfe/OpnameTableField.tsx",
        // External Pages
        "./history_viewer": "./src/external-pages/HistoryViewerPage.tsx",
        "./table_preset_builder": "./src/external-pages/TablePresetBuilderPage.tsx",
      },
      shared: {
        react: { singleton: true, requiredVersion: false },
        "react-dom": { singleton: true, requiredVersion: false },
        "react-hook-form": { singleton: true, requiredVersion: false },
      },
    }),
    new HtmlWebpackPlugin({
      templateContent: `<!doctype html>
<html lang="id">
<head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>Innanda MFE Preview</title></head>
<body style="margin:0;padding:24px;background:#f8fafc;font-family:Inter,system-ui,sans-serif;"><div id="root"></div></body>
</html>`,
    }),
  ],
};

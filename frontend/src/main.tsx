import React from "react";
import ReactDOM from "react-dom/client";
import { Provider } from "react-redux";
import { BrowserRouter } from "react-router-dom";
import { CssBaseline, ThemeProvider, createTheme } from "@mui/material";
import { AuthProvider } from "./auth";
import { store } from "./store";
import App from "./App";
import "./styles.css";

const theme = createTheme({
  palette: { mode: "light", primary: { main: "#176b5b" }, secondary: { main: "#f2a94b" }, background: { default: "#f4f7f5", paper: "#ffffff" } },
  typography: { fontFamily: '"Inter", "Segoe UI", sans-serif', button: { textTransform: "none", fontWeight: 700 } },
  shape: { borderRadius: 14 }
});

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Provider store={store}>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <BrowserRouter>
          <AuthProvider><App /></AuthProvider>
        </BrowserRouter>
      </ThemeProvider>
    </Provider>
  </React.StrictMode>
);

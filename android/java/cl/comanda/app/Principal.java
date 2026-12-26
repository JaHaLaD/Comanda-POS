package cl.comanda.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.NotificationManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.net.http.SslError;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.os.SystemClock;
import android.provider.Settings;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.SslErrorHandler;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Comanda en pantalla completa: la misma página que abre el navegador, servida por el PC del local. */
public class Principal extends Activity {
    private static final int ARCHIVO = 1;
    private static final Pattern DIRECCION = Pattern.compile("(?:https://)?(\\d{1,3}(?:\\.\\d{1,3}){3})(?::(\\d{2,5}))?/?");

    private Memoria memoria;
    private FrameLayout todo;
    /** Vacía si Android cerró la página y Comanda no está a la vista: se abre de nuevo al volver. */
    private WebView web;
    private long cierre;
    private LinearLayout ayuda;
    private TextView mensaje;
    private EditText direccion;
    private ValueCallback<Uri[]> archivo;
    private boolean fallo;
    private String rutaPendiente = "";

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        memoria = new Memoria(this);
        if (memoria.base().isEmpty()) memoria.base(direccionDelLocal());
        todo = new FrameLayout(this);
        crearWeb();
        todo.addView(crearAyuda());
        setContentView(todo);
        tomarRuta(getIntent());
        if (memoria.base().isEmpty()) mostrarAyuda("Escribe la dirección del PC del local. Aparece en Comanda, en Configuración → Servidor y equipos.");
        else cargar();
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void crearWeb() {
        web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setTextZoom(100);
        web.setWebViewClient(new Cliente());
        web.setWebChromeClient(new Cromo());
        web.addJavascriptInterface(new Puente(), "ComandaAndroid");
        todo.addView(web, 0, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    }

    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); setIntent(i); tomarRuta(i); irARuta(); }
    @Override protected void onResume() { super.onResume(); Escucha.visible = true; if (web == null) { crearWeb(); cargar(); } mandar(Escucha.REVISAR); }
    @Override protected void onPause() { Escucha.visible = false; CookieManager.getInstance().flush(); super.onPause(); }
    @Override protected void onDestroy() { Escucha.mostrando = false; if (web != null) web.destroy(); super.onDestroy(); }
    @SuppressWarnings("deprecation")
    @Override public void onBackPressed() { if (ayuda.getVisibility() != View.VISIBLE && web != null && web.canGoBack()) web.goBack(); else moveTaskToBack(true); }

    private void cargar() {
        fallo = false;
        ayuda.setVisibility(View.GONE);
        web.setVisibility(View.VISIBLE);
        web.loadUrl(memoria.base() + "/" + (rutaPendiente.isEmpty() ? "" : "#/" + rutaPendiente));
        rutaPendiente = "";
    }
    private boolean esDelLocal(Uri u) { return ("https://" + u.getAuthority()).equals(memoria.base()) && "https".equals(u.getScheme()); }

    /** El servidor la deja escrita dentro de la app al entregarla. */
    private String direccionDelLocal() {
        try (InputStream e = getAssets().open("servidor.json")) {
            ByteArrayOutputStream o = new ByteArrayOutputStream();
            byte[] x = new byte[4096];
            for (int n; (n = e.read(x)) > 0; ) o.write(x, 0, n);
            JSONArray d = new JSONObject(o.toString("UTF-8")).optJSONArray("direcciones");
            return d == null ? "" : d.optString(0);
        } catch (IOException | JSONException e) { return ""; }
    }

    private void tomarRuta(Intent i) {
        String r = i == null ? null : i.getStringExtra("ruta");
        rutaPendiente = r != null && r.matches("[a-z]{1,20}(/[\\w-]{1,60})?") ? r : "";
    }
    private void irARuta() {
        if (rutaPendiente.isEmpty() || web == null) return;
        web.evaluateJavascript("location.hash='/" + rutaPendiente + "'", null);
        rutaPendiente = "";
    }
    private void mandar(String accion) {
        if (!memoria.turno() && !Escucha.PROBAR.equals(accion)) return;
        iniciar(accion);
    }
    /** El servicio se detiene solo si el turno terminó. Detenerlo desde aquí, con otro pedido en camino, haría que Android cierre la app. */
    private void iniciar(String accion) {
        try { startForegroundService(new Intent(this, Escucha.class).setAction(accion)); } catch (RuntimeException e) { /* Android no lo permitió ahora: se intenta al volver a la app */ }
    }

    // ---------- Cuando no se puede abrir ----------
    private View crearAyuda() {
        int m = Math.round(24 * getResources().getDisplayMetrics().density);
        ayuda = new LinearLayout(this);
        ayuda.setOrientation(LinearLayout.VERTICAL);
        ayuda.setGravity(Gravity.CENTER);
        ayuda.setPadding(m, m, m, m);
        ayuda.setBackgroundColor(Color.WHITE);
        ayuda.setVisibility(View.GONE);
        mensaje = new TextView(this);
        mensaje.setTextSize(18);
        mensaje.setTextColor(Color.BLACK);
        direccion = new EditText(this);
        direccion.setHint("192.168.1.10");
        direccion.setTextColor(Color.BLACK);
        direccion.setHintTextColor(Color.GRAY);
        direccion.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        Button b = new Button(this);
        b.setText("Conectar");
        b.setOnClickListener(v -> {
            Matcher x = DIRECCION.matcher(direccion.getText().toString().trim());
            if (!x.matches()) { mensaje.setText("Esa dirección no es válida. Debe ser como 192.168.1.10"); return; }
            memoria.base("https://" + x.group(1) + ":" + (x.group(2) == null ? "7443" : x.group(2)));
            if (web == null) crearWeb();
            cargar();
        });
        ayuda.addView(mensaje);
        ayuda.addView(direccion, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        ayuda.addView(b, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        return ayuda;
    }
    private void mostrarAyuda(String texto) {
        fallo = true;
        mensaje.setText(texto);
        direccion.setText(memoria.base().replace("https://", ""));
        if (web != null) web.setVisibility(View.GONE);
        ayuda.setVisibility(View.VISIBLE);
    }

    private final class Cliente extends WebViewClient {
        @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest q) {
            Uri u = q.getUrl();
            if (esDelLocal(u)) return false;
            // Lo de afuera (un mapa, un teléfono) se abre en su propia app, nunca dentro de Comanda.
            if (u.getScheme() != null && u.getScheme().matches("https?|tel|geo"))
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (ActivityNotFoundException e) { /* no hay con qué abrirlo */ }
            return true;
        }
        @Override public void onReceivedError(WebView v, WebResourceRequest q, WebResourceError e) {
            if (q.isForMainFrame()) mostrarAyuda("No encuentro el PC del local. Revisa que esté encendido y que este teléfono use el wifi del local.");
        }
        @Override public void onReceivedSslError(WebView v, SslErrorHandler h, SslError e) {
            h.cancel();
            mostrarAyuda("El PC que respondió no es el de tu local, o Comanda se instaló de nuevo ahí. Si fue eso, quita esta app y descárgala otra vez.");
        }
        /** Android cierra la página si falta memoria o si falla. Sin esto se llevaría la app entera, con los avisos. */
        @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
            if (v != web) return true;
            todo.removeView(web);
            web.destroy();
            web = null;
            Escucha.mostrando = false;
            long ahora = SystemClock.elapsedRealtime();
            boolean seguido = cierre != 0 && ahora - cierre < 10_000;
            cierre = ahora;
            if (seguido) mostrarAyuda("Comanda se cerró dos veces seguidas en este teléfono. Cierra otras apps y toca Conectar.");
            else if (Escucha.visible) { crearWeb(); cargar(); }
            else mandar(Escucha.REVISAR);
            return true;
        }
        @Override public void onPageFinished(WebView v, String url) { if (!fallo) irARuta(); }
    }

    private final class Cromo extends WebChromeClient {
        @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> listo, FileChooserParams p) {
            if (archivo != null) archivo.onReceiveValue(null);
            archivo = listo;
            try { startActivityForResult(p.createIntent(), ARCHIVO); } catch (ActivityNotFoundException e) { archivo = null; return false; }
            return true;
        }
    }
    @Override protected void onActivityResult(int cual, int r, Intent i) {
        super.onActivityResult(cual, r, i);
        if (cual != ARCHIVO || archivo == null) return;
        archivo.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(r, i));
        archivo = null;
    }

    // ---------- Lo que la página puede pedir (src/avisos/equipo.ts) ----------
    private final class Puente {
        @JavascriptInterface public void ajustar(String json) {
            final JSONObject a;
            try { a = new JSONObject(json); } catch (JSONException e) { return; }
            memoria.ajustes(a);
            runOnUiThread(Principal.this::pantalla);
        }
        @JavascriptInterface public void turno(boolean activo) {
            memoria.turno(activo);
            runOnUiThread(() -> {
                pantalla();
                if (activo) mandar(Escucha.REVISAR); else if (Escucha.viva) iniciar(Escucha.REVISAR);
            });
        }
        @JavascriptInterface public void mostrando(boolean si) { Escucha.mostrando = si; runOnUiThread(() -> mandar(Escucha.REVISAR)); }
        @JavascriptInterface public void atendido(String clave, String desde) { memoria.anotar("atendidos", clave, desde); }
        @JavascriptInterface public String atendidos() { return memoria.leer("atendidos").toString(); }
        @JavascriptInterface public void probar() { runOnUiThread(() -> mandar(Escucha.PROBAR)); }
        @JavascriptInterface public String estado() {
            try {
                return new JSONObject().put("version", getPackageManager().getPackageInfo(getPackageName(), 0).versionName)
                    .put("notificaciones", getSystemService(NotificationManager.class).areNotificationsEnabled())
                    .put("bateria", getSystemService(PowerManager.class).isIgnoringBatteryOptimizations(getPackageName()))
                    .put("conectada", Escucha.conectada).toString();
            } catch (Exception e) { return "{}"; }
        }
        @JavascriptInterface public void pedirPermiso(String cual) { runOnUiThread(() -> pedir(cual)); }
    }
    private void pantalla() {
        if (memoria.turno() && memoria.ajustes().optBoolean("pantalla")) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }
    @SuppressLint("BatteryLife") // La app no pasa por una tienda, y sin esto Android la duerme con la pantalla bloqueada.
    private void pedir(String cual) {
        Uri esta = Uri.fromParts("package", getPackageName(), null);
        try {
            if ("bateria".equals(cual)) startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, esta));
            // Si ya se negó antes, Android no vuelve a preguntar: se abre la pantalla donde se cambia.
            else if (Build.VERSION.SDK_INT >= 33 && (shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS) || !memoria.ya("sonados", "pidio", "1"))) {
                memoria.anotar("sonados", "pidio", "1");
                requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, 0);
            } else startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName()));
        } catch (ActivityNotFoundException e) { startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, esta)); }
    }
}

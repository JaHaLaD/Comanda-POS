package cl.comanda.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.net.Uri;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.service.notification.StatusBarNotification;
import android.webkit.CookieManager;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Mientras dura el turno escucha al PC del local por el wifi, también con la pantalla bloqueada, y muestra los avisos. */
public class Escucha extends Service {
    static final String VOY = "voy", PROBAR = "probar", REVISAR = "revisar";
    /** Comanda está a la vista y ya muestra los avisos: aquí no se repiten. */
    static volatile boolean visible, mostrando, conectada, viva;
    private static final int FIJA = 1, AVISO = 2;
    private static final String CANAL_FIJO = "conexion";

    private final Handler mano = new Handler(Looper.getMainLooper());
    private Memoria memoria;
    private NotificationManager avisador;
    private PowerManager.WakeLock despierto;
    private WifiManager.WifiLock wifi;
    private volatile Thread hilo;
    private volatile HttpURLConnection conexion;
    private JSONObject ultimo;
    private String estado = "";
    private int pedido;

    @Override public IBinder onBind(Intent i) { return null; }

    @SuppressWarnings("deprecation") // El modo nuevo del wifi solo sirve con la pantalla encendida.
    @Override public void onCreate() {
        viva = true;
        memoria = new Memoria(this);
        avisador = getSystemService(NotificationManager.class);
        NotificationChannel c = new NotificationChannel(CANAL_FIJO, "Conexión con el local", NotificationManager.IMPORTANCE_LOW);
        c.setShowBadge(false);
        avisador.createNotificationChannel(c);
        despierto = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "comanda:avisos");
        despierto.setReferenceCounted(false);
        wifi = ((WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE)).createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "comanda:avisos");
        wifi.setReferenceCounted(false);
    }

    @Override public int onStartCommand(Intent i, int marcas, int n) {
        pedido = n;
        try {
            Notification fija = fija();
            if (Build.VERSION.SDK_INT >= 34) startForeground(FIJA, fija, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
            else startForeground(FIJA, fija);
        } catch (RuntimeException e) { stopSelf(n); return START_NOT_STICKY; }
        String accion = i == null ? null : i.getAction();
        if (VOY.equals(accion)) {
            memoria.anotar("atendidos", i.getStringExtra("clave"), i.getStringExtra("desde"));
            avisador.cancel(i.getStringExtra("etiqueta"), AVISO);
        } else if (PROBAR.equals(accion)) mano.postDelayed(this::probar, 5000);
        else if (REVISAR.equals(accion)) revisar();
        if (!memoria.turno()) { callar(); stopSelf(n); return START_NOT_STICKY; }
        if (hilo == null) {
            despierto.acquire();
            wifi.acquire();
            hilo = new Thread(this::escuchar, "avisos");
            hilo.start();
        }
        // Android cierra la app a veces (falta memoria, o Google actualiza sus servicios): así la vuelve a partir solo.
        return START_STICKY;
    }

    @Override public void onDestroy() {
        viva = false;
        callar();
        mano.removeCallbacksAndMessages(null);
        avisador.cancelAll();
    }
    private void callar() {
        Thread h = hilo;
        hilo = null;
        conectada = false;
        ultimo = null;
        estado = "";
        if (h != null) h.interrupt();
        HttpURLConnection c = conexion;
        conexion = null;
        if (c != null) new Thread(c::disconnect).start();
        if (despierto.isHeld()) despierto.release();
        if (wifi.isHeld()) wifi.release();
    }

    // ---------- Conexión ----------
    private void escuchar() {
        final Thread yo = Thread.currentThread();
        int espera = 2;
        while (hilo == yo) {
            try {
                HttpURLConnection c = (HttpURLConnection) new URL(memoria.base() + "/api/avisos").openConnection();
                conexion = c;
                String llave = CookieManager.getInstance().getCookie(memoria.base());
                if (llave != null) c.setRequestProperty("Cookie", llave);
                c.setInstanceFollowRedirects(false);
                c.setConnectTimeout(8000);
                // El servidor da señales cada 20 segundos: con un minuto de silencio, se cortó.
                c.setReadTimeout(60_000);
                int codigo = c.getResponseCode();
                if (codigo == 401) { mano.post(() -> { if (hilo == yo) terminar(); }); return; }
                if (codigo != 200) throw new IOException("HTTP " + codigo);
                espera = 2;
                mano.post(() -> { if (hilo == yo) conectar(true); });
                try (BufferedReader r = new BufferedReader(new InputStreamReader(c.getInputStream(), StandardCharsets.UTF_8))) {
                    for (String l; hilo == yo && (l = r.readLine()) != null; )
                        if (l.startsWith("data: ")) { final String datos = l.substring(6); mano.post(() -> { if (hilo == yo) recibir(datos); }); }
                }
            } catch (IOException | RuntimeException e) { /* se reintenta */ }
            if (hilo != yo) return;
            mano.post(() -> { if (hilo == yo) conectar(false); });
            try { Thread.sleep(espera * 1000L); } catch (InterruptedException e) { return; }
            espera = Math.min(30, espera * 2);
        }
    }

    private void conectar(boolean si) {
        if (hilo == null) return;
        conectada = si;
        if (!si) mostrarEstado("Sin conexión con el PC del local: no llegarán avisos");
    }
    private void mostrarEstado(String x) {
        if (x.equals(estado)) return;
        estado = x;
        avisador.notify(FIJA, fija());
    }
    /** Con el número del último pedido, Android no lo detiene si viene otro en camino: ese parte de nuevo. */
    private void terminar() { memoria.turno(false); callar(); stopSelf(pedido); }

    // ---------- Avisos ----------
    private void recibir(String datos) {
        if (hilo == null) return;
        try { ultimo = new JSONObject(datos); } catch (JSONException e) { return; }
        if (ultimo.isNull("usuario")) { terminar(); return; }
        mostrarEstado("Avisando a " + ultimo.optString("usuario"));
        revisar();
    }

    private void revisar() {
        if (ultimo == null) return;
        JSONArray lista = ultimo.optJSONArray("avisos");
        JSONArray sin = memoria.ajustes().optJSONArray("sinEstaciones");
        Set<String> vigentes = new HashSet<>();
        boolean aLaVista = visible && mostrando;
        boolean sono = false;
        for (int i = 0; lista != null && i < lista.length(); i++) {
            JSONObject a = lista.optJSONObject(i);
            String clave = a.optString("clave"), desde = a.optString("desde"), etiqueta = a.optString("tipo") + "|" + clave;
            if (contiene(sin, a.optString("estacionId")) || memoria.ya("atendidos", clave, desde)) continue;
            if (!aLaVista) vigentes.add(etiqueta);
            if (memoria.ya("sonados", etiqueta, desde)) continue;
            memoria.anotar("sonados", etiqueta, desde);
            if (aLaVista) continue;
            avisar(etiqueta, a, !sono);
            sono = true;
        }
        for (StatusBarNotification n : avisador.getActiveNotifications())
            if (n.getId() == AVISO && !"prueba".equals(n.getTag()) && !vigentes.contains(n.getTag())) avisador.cancel(n.getTag(), AVISO);
    }
    private static boolean contiene(JSONArray xs, String x) {
        for (int i = 0; xs != null && !x.isEmpty() && i < xs.length(); i++) if (x.equals(xs.optString(i))) return true;
        return false;
    }

    private void avisar(String etiqueta, JSONObject a, boolean conSonido) {
        String titulo = (ultimo != null && ultimo.optBoolean("practica") ? "PRÁCTICA · " : "") + a.optString("titulo");
        Notification.Builder b = new Notification.Builder(this, canal())
            .setSmallIcon(R.drawable.campana).setContentTitle(titulo).setContentText(a.optString("texto"))
            .setStyle(new Notification.BigTextStyle().bigText(a.optString("texto")))
            .setCategory(Notification.CATEGORY_CALL).setVisibility(Notification.VISIBILITY_PUBLIC)
            .setAutoCancel(true).setContentIntent(abrir(etiqueta, a.optString("ruta")));
        // Varios a la vez suenan una sola vez.
        if (!conSonido) b.setGroup("comanda").setGroupAlertBehavior(Notification.GROUP_ALERT_SUMMARY);
        if (!a.optString("clave").isEmpty()) {
            Intent voy = new Intent(this, Escucha.class).setAction(VOY).setData(Uri.fromParts("aviso", etiqueta, null))
                .putExtra("clave", a.optString("clave")).putExtra("desde", a.optString("desde")).putExtra("etiqueta", etiqueta);
            b.addAction(new Notification.Action.Builder(null, "Ya voy", PendingIntent.getService(this, 0, voy, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE)).build());
        }
        avisador.notify(etiqueta, AVISO, b.build());
    }
    private void probar() {
        try { avisar("prueba", new JSONObject().put("titulo", "Mesa 4: listo para servir").put("texto", "Esto es una prueba. Así te avisará Comanda."), true); } catch (JSONException e) { /* no pasa */ }
    }

    private PendingIntent abrir(String etiqueta, String ruta) {
        Intent i = new Intent(this, Principal.class).setData(Uri.fromParts("aviso", etiqueta, null)).putExtra("ruta", ruta);
        return PendingIntent.getActivity(this, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
    private Notification fija() {
        return new Notification.Builder(this, CANAL_FIJO).setSmallIcon(R.drawable.campana).setContentTitle("Comanda")
            .setContentText(estado.isEmpty() ? "Conectando con el PC del local…" : estado).setOngoing(true).setOnlyAlertOnce(true).setContentIntent(abrir("fija", "")).build();
    }

    /** Android no deja cambiar el sonido de un canal: hay uno por cada combinación y se borra el anterior. */
    private String canal() {
        JSONObject a = memoria.ajustes();
        boolean sonido = a.optBoolean("sonido", true), vibrar = a.optBoolean("vibrar", true);
        String tono = a.optString("tono", "campana");
        String id = "aviso_" + (sonido ? tono : "mudo") + (vibrar ? "_v" : "");
        if (avisador.getNotificationChannel(id) == null) {
            NotificationChannel c = new NotificationChannel(id, "Avisos de pedidos y mesas", NotificationManager.IMPORTANCE_HIGH);
            int sonidoId = getResources().getIdentifier("tono_" + tono, "raw", getPackageName());
            c.setSound(sonido && sonidoId != 0 ? Uri.parse("android.resource://" + getPackageName() + "/raw/tono_" + tono) : null,
                new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
            c.enableVibration(vibrar);
            if (vibrar) c.setVibrationPattern(new long[] {0, 300, 150, 300, 150, 300});
            c.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            avisador.createNotificationChannel(c);
        }
        for (NotificationChannel c : avisador.getNotificationChannels()) if (c.getId().startsWith("aviso_") && !c.getId().equals(id)) avisador.deleteNotificationChannel(c.getId());
        return id;
    }
}

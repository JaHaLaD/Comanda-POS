package cl.comanda.app;

import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Lo que la app recuerda en este teléfono. No guarda ventas ni PIN: eso queda dentro de la página. */
final class Memoria {
    private static final int MAX = 400;
    private final SharedPreferences p;

    Memoria(Context c) { p = c.getSharedPreferences("comanda", Context.MODE_PRIVATE); }

    String base() { return p.getString("base", ""); }
    void base(String x) { p.edit().putString("base", x).apply(); }
    boolean turno() { return p.getBoolean("turno", false); }
    /** Se guarda al momento: si Android cierra la app justo después, el servicio parte solo y tiene que saber que sigue el turno. */
    void turno(boolean x) { p.edit().putBoolean("turno", x).commit(); }
    JSONObject ajustes() { return leer("ajustes"); }
    void ajustes(JSONObject x) { p.edit().putString("ajustes", x.toString()).apply(); }

    JSONObject leer(String clave) {
        try { return new JSONObject(p.getString(clave, "{}")); } catch (JSONException e) { return new JSONObject(); }
    }
    /** Hasta qué momento se atendió («atendidos») o ya sonó («sonados») cada cosa. */
    synchronized boolean ya(String lista, String clave, String desde) { return leer(lista).optString(clave).compareTo(desde) >= 0; }
    synchronized void anotar(String lista, String clave, String desde) {
        if (ya(lista, clave, desde)) return;
        JSONObject o = leer(lista);
        try {
            o.remove(clave);
            JSONArray nombres = o.names();
            for (int i = 0; nombres != null && i < nombres.length() - MAX; i++) o.remove(nombres.getString(i));
            o.put(clave, desde);
        } catch (JSONException e) { return; }
        p.edit().putString(lista, o.toString()).apply();
    }
}

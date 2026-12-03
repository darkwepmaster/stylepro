using StyleProAdmin;
using Xunit;

namespace StyleProAdmin.Tests;

public class ValidacionesTests
{
    [Fact] public void ServicioValidoNoTieneErrores() => Assert.Null(Validaciones.Servicio(new("Corte", null, "Corte", 35m, 40, true)));
    [Theory, InlineData("", "Corte", 35, 40), InlineData("Corte", "", 35, 40), InlineData("Corte", "Corte", -1, 40), InlineData("Corte", "Corte", 35, 2)]
    public void ServicioInvalidoDevuelveMensaje(string nombre, string cat, int precio, int dur) =>
        Assert.NotNull(Validaciones.Servicio(new(nombre, null, cat, precio, dur, true)));

    [Fact] public void EstilistaExigeCorreoValidoYContrasenaDe8() 
    {
        Assert.Null(Validaciones.Estilista(new("Ana", "Ruiz", "ana@stylepro.pe", "999", "Clave1234", "Corte", null)));
        Assert.NotNull(Validaciones.Estilista(new("Ana", "Ruiz", "ana-sin-arroba", "999", "Clave1234", "Corte", null)));
        Assert.NotNull(Validaciones.Estilista(new("Ana", "Ruiz", "ana@stylepro.pe", "999", "corta", "Corte", null)));
    }

    [Fact] public void HorarioValidoSeConvierte()
    {
        var (hs, err) = Validaciones.Horarios(new[] { new HorarioRequest(1, "09:00", "19:00") });
        Assert.Null(err); Assert.Equal(TimeSpan.FromHours(9), hs![0].HoraInicio);
    }
    [Theory, InlineData(0, "09:00", "10:00"), InlineData(8, "09:00", "10:00"), InlineData(1, "10:00", "09:00"), InlineData(1, "xx", "10:00")]
    public void HorarioInvalidoSeRechaza(int dia, string ini, string fin) => Assert.NotNull(Validaciones.Horarios(new[] { new HorarioRequest(dia, ini, fin) }).Error);

    [Fact] public void LosNombresDeDiaCoincidenConDayOfWeekDeJava()
    {
        Assert.Equal("MONDAY", Validaciones.NombreDia(1)); Assert.Equal("SUNDAY", Validaciones.NombreDia(7));
        Assert.Equal(6, Validaciones.NumeroDia("saturday"));
    }
    [Fact] public void BCryptGeneraHashCompatibleConSpring()
    {
        var h = BCrypt.Net.BCrypt.HashPassword("Clave1234", 10);
        Assert.StartsWith("$2", h); Assert.True(BCrypt.Net.BCrypt.Verify("Clave1234", h));
    }
}

extends SceneSpec

const HIT_AMOUNT := 3.0
const GOLD := 7


func spec() -> void:
	describe(
		"HUD",
		func() -> void:
			it(
				"shows the player's health after a hit and the gold they gain",
				func() -> void:
					var run := await start_run("A")
					var player := run.player
					if player == null:
						return
					clear_enemies(run)
					var hud := find(HudBridge) as HudBridge
					expect(hud.health_bar.max_health).to(eq(player.max_health))
					expect(hud.health_bar.health).to(eq(player.current_health))
					expect(hud.gold_label.text).to(eq("0 gold"))

					player.take_hit(HitInfo.new(HIT_AMOUNT))
					await tree.process_frame
					expect(player.current_health).to(eq(player.max_health - HIT_AMOUNT))
					expect(hud.health_bar.health).to(eq(player.current_health))
					expect(hud.health_bar.value).to(
						be_close_to(player.current_health / player.max_health * 100.0, 0.01)
					)

					player.gold_gained.emit(GOLD)
					expect(hud.gold_label.text).to(eq("%d gold" % GOLD)),
			),
	)

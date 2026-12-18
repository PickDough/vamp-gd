extends SceneSpec

## The HUD's FlowPanel starts a combo on a jump (points and a full meter, the combo hidden before), keeps scoring
## without draining while the player is airborne, then drains on the ground until the combo is banked as score.

const BANK_TIMEOUT := 10.0


func spec() -> void:
	describe(
		"Flow panel",
		func() -> void:
			it(
				"scores a jump, holds the meter in the air and banks the combo once it drains",
				func() -> void:
					var run := await start_run("A")
					var player: PlayerBody = run.player
					if player == null:
						return
					var panel: FlowPanel = TreeQuery.must_find_under(tree.current_scene, FlowPanel)
					var combo := panel.get_node("%Combo") as Control
					var score_label := panel.get_node("%ScoreLabel") as Label
					var landed := func() -> bool:
						return player.is_on_floor()
					if not await wait_until(landed, "the player stands on the floor", 3.0):
						return
					await tree.process_frame
					expect(panel.flow.is_active).to(be_false())
					expect(combo.visible).to(be_false())

					await tap(&"ui_accept")
					var combo_started := func() -> bool:
						return panel.flow.is_active and combo.visible
					if not await wait_until(combo_started, "the jump starts a combo", 1.0):
						return
					expect(panel.flow.points_of(PlayerFlow.Move.JUMP)).to(
						eq(player.player_attributes.flow_jump_points)
					)

					await wait_seconds(0.1)
					expect(panel.flow.meter).to(eq(1.0))
					expect(panel.flow.points_of(PlayerFlow.Move.AIR_TIME)).to(be_greater_than(0.0))

					var banked := func() -> bool:
						return panel.flow.banked_points > 0
					if not await wait_until(banked, "the combo is banked", BANK_TIMEOUT):
						return
					expect(panel.flow.is_active).to(be_false())
					expect(score_label.text).to(eq("SCORE %d" % panel.flow.banked_points)),
			),
	)
